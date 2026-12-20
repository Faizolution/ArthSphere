const mongoose = require("mongoose");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const {
  EXPENSE_CATEGORIES,
  OPERATING_EXPENSE_STATUSES,
} = require("../schemas/OperatingExpenseSchema");
const {
  SUPPORTED_CURRENCIES,
  PAYMENT_METHODS,
  isPositiveMinorUnits,
  isValidObjectId,
} = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");
const {
  escapeRegex,
  parseStrictPositiveInt,
  parseDateInput,
  assertAllowedBodyKeys,
  buildPaginationMeta,
  parseSortParams,
} = require("../utils/queryHelpers");
const { assertValidBusinessId } = require("./businessIntegrityService");
const { emitBusinessEvent } = require("./eventBusService");

const WRITABLE_EXPENSE_FIELDS = new Set([
  "description",
  "category",
  "amount",
  "currency",
  "expenseDate",
  "dueDate",
  "status",
  "paymentDate",
  "paymentMethod",
  "reference",
  "notes",
]);

const ALLOWED_EXPENSE_SORT_FIELDS = new Set([
  "expenseDate",
  "dueDate",
  "paymentDate",
  "amount",
  "category",
  "status",
  "createdAt",
]);

function formatExpense(doc, now = new Date()) {
  const plain = typeof doc.toObject === "function" ? doc.toObject() : doc;
  const effectiveDue = plain.dueDate || plain.expenseDate;
  const isOverdue = Boolean(
    plain.status === "UNPAID" &&
      effectiveDue &&
      new Date(effectiveDue).getTime() < now.getTime()
  );

  return {
    ...plain,
    amountPaise: plain.amount,
    isOverdue,
  };
}

/**
 * Creates a business-scoped OperatingExpense (must remain distinct from SupplierBill).
 */
async function createOperatingExpense({ businessId, body }) {
  assertValidBusinessId(businessId);
  assertAllowedBodyKeys(body, WRITABLE_EXPENSE_FIELDS);

  const status = String(body.status || "UNPAID")
    .trim()
    .toUpperCase();
  if (!["UNPAID", "PAID"].includes(status)) {
    throw new ServiceError(
      `New operating expenses can only be created as UNPAID or PAID (received ${status}).`,
      "INVALID_INITIAL_EXPENSE_STATUS",
      400,
      { field: "status" }
    );
  }

  if (!isPositiveMinorUnits(body.amount)) {
    throw new ServiceError(
      "Expense amount must be a strictly positive integer in minor units (paise).",
      "INVALID_EXPENSE_AMOUNT",
      400,
      { field: "amount" }
    );
  }

  const category = String(body.category || "MISCELLANEOUS")
    .trim()
    .toUpperCase();
  if (!EXPENSE_CATEGORIES.includes(category)) {
    throw new ServiceError(
      `Invalid expense category '${category}'.`,
      "INVALID_EXPENSE_CATEGORY",
      400,
      { field: "category" }
    );
  }

  const currency = String(body.currency || "INR")
    .trim()
    .toUpperCase();
  if (!SUPPORTED_CURRENCIES.includes(currency)) {
    throw new ServiceError(
      `Unsupported currency '${currency}'.`,
      "INVALID_CURRENCY",
      400,
      { field: "currency" }
    );
  }

  const expenseDate = parseDateInput(body.expenseDate, "expenseDate");
  const dueDate =
    body.dueDate !== undefined && body.dueDate !== null
      ? parseDateInput(body.dueDate, "dueDate")
      : undefined;

  let paymentDate;
  let paymentMethod;
  if (status === "PAID") {
    paymentDate = body.paymentDate
      ? parseDateInput(body.paymentDate, "paymentDate")
      : new Date();
    paymentMethod = String(body.paymentMethod || "BANK_TRANSFER")
      .trim()
      .toUpperCase();
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      throw new ServiceError(
        `Invalid paymentMethod '${paymentMethod}'.`,
        "INVALID_PAYMENT_METHOD",
        400,
        { field: "paymentMethod" }
      );
    }
  } else if (body.paymentDate !== undefined && body.paymentDate !== null) {
    throw new ServiceError(
      "An UNPAID operating expense cannot include a paymentDate.",
      "INVALID_PAYMENT_DATE",
      400,
      { field: "paymentDate" }
    );
  }

  const doc = new OperatingExpenseModel({
    businessId,
    description: body.description,
    category,
    amount: body.amount,
    currency,
    expenseDate,
    dueDate,
    status,
    paymentDate,
    paymentMethod,
    reference: body.reference,
    notes: body.notes,
  });

  await doc.validate();
  await doc.save();
  await emitBusinessEvent({
    businessId,
    type: "LEDGER_UPDATED",
    payload: { entityType: "OperatingExpense", expenseId: String(doc._id) },
  });
  return formatExpense(doc);
}

/**
 * Retrieves a single business-scoped OperatingExpense.
 */
async function getOperatingExpenseById({ businessId, expenseId }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(expenseId)) {
    throw new ServiceError(
      "Malformed operating expense ID provided.",
      "INVALID_EXPENSE_ID",
      400
    );
  }

  const doc = await OperatingExpenseModel.findOne({
    _id: expenseId,
    businessId,
  }).lean();

  if (!doc) {
    throw new ServiceError(
      "Operating expense not found in the authorized business.",
      "EXPENSE_NOT_FOUND",
      404
    );
  }

  return formatExpense(doc);
}

/**
 * Updates an UNPAID OperatingExpense (PAID/CANCELLED expenses are locked for audit integrity).
 */
async function updateOperatingExpense({ businessId, expenseId, body }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(expenseId)) {
    throw new ServiceError(
      "Malformed operating expense ID provided.",
      "INVALID_EXPENSE_ID",
      400
    );
  }

  const editableFields = new Set([
    "description",
    "category",
    "amount",
    "currency",
    "expenseDate",
    "dueDate",
    "reference",
    "notes",
  ]);
  assertAllowedBodyKeys(body, editableFields, undefined, {
    requireNonEmpty: true,
  });

  const doc = await OperatingExpenseModel.findOne({
    _id: expenseId,
    businessId,
  });
  if (!doc) {
    throw new ServiceError(
      "Operating expense not found in the authorized business.",
      "EXPENSE_NOT_FOUND",
      404
    );
  }

  if (doc.status !== "UNPAID") {
    throw new ServiceError(
      `Only UNPAID operating expenses can be edited (current status: ${doc.status}).`,
      "EXPENSE_NOT_EDITABLE",
      400
    );
  }

  if (body.description !== undefined) doc.description = body.description;
  if (body.category !== undefined) {
    doc.category = String(body.category).trim().toUpperCase();
  }
  if (body.amount !== undefined) {
    if (!isPositiveMinorUnits(body.amount)) {
      throw new ServiceError(
        "Expense amount must be a strictly positive integer in minor units (paise).",
        "INVALID_EXPENSE_AMOUNT",
        400,
        { field: "amount" }
      );
    }
    doc.amount = body.amount;
  }
  if (body.currency !== undefined) {
    doc.currency = String(body.currency).trim().toUpperCase();
  }
  if (body.expenseDate !== undefined) {
    doc.expenseDate = parseDateInput(body.expenseDate, "expenseDate");
  }
  if (body.dueDate !== undefined) {
    doc.dueDate =
      body.dueDate === null ? undefined : parseDateInput(body.dueDate, "dueDate");
  }
  if (body.reference !== undefined) doc.reference = body.reference;
  if (body.notes !== undefined) doc.notes = body.notes;

  await doc.validate();
  await doc.save();
  await emitBusinessEvent({
    businessId,
    type: "LEDGER_UPDATED",
    payload: { entityType: "OperatingExpense", expenseId: String(doc._id) },
  });
  return formatExpense(doc);
}

/**
 * Transitions an UNPAID OperatingExpense to PAID with atomic status guard.
 */
async function payOperatingExpense({ businessId, expenseId, body = {} }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(expenseId)) {
    throw new ServiceError(
      "Malformed operating expense ID provided.",
      "INVALID_EXPENSE_ID",
      400
    );
  }

  assertAllowedBodyKeys(
    body,
    new Set(["paymentDate", "paymentMethod", "reference", "notes"])
  );

  const paymentDate = body.paymentDate
    ? parseDateInput(body.paymentDate, "paymentDate")
    : new Date();
  const paymentMethod = String(body.paymentMethod || "BANK_TRANSFER")
    .trim()
    .toUpperCase();
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw new ServiceError(
      `Invalid paymentMethod '${paymentMethod}'.`,
      "INVALID_PAYMENT_METHOD",
      400,
      { field: "paymentMethod" }
    );
  }

  const setUpdate = {
    status: "PAID",
    paymentDate,
    paymentMethod,
  };
  if (body.reference !== undefined) setUpdate.reference = body.reference;
  if (body.notes !== undefined) setUpdate.notes = body.notes;

  const updated = await OperatingExpenseModel.findOneAndUpdate(
    { _id: expenseId, businessId, status: "UNPAID" },
    { $set: setUpdate },
    { returnDocument: "after", runValidators: true }
  );

  if (updated) {
    await emitBusinessEvent({
      businessId,
      type: "LEDGER_UPDATED",
      payload: { entityType: "OperatingExpense", expenseId: String(updated._id), status: "PAID" },
    });
    return formatExpense(updated);
  }

  const existing = await OperatingExpenseModel.findOne({
    _id: expenseId,
    businessId,
  }).lean();
  if (!existing) {
    throw new ServiceError(
      "Operating expense not found in the authorized business.",
      "EXPENSE_NOT_FOUND",
      404
    );
  }
  throw new ServiceError(
    `Operating expense cannot be paid in status '${existing.status}'.`,
    "INVALID_STATUS_TRANSITION",
    400
  );
}

/**
 * Cancels an UNPAID OperatingExpense (PAID expenses cannot be voided to preserve cash history).
 */
async function cancelOperatingExpense({ businessId, expenseId }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(expenseId)) {
    throw new ServiceError(
      "Malformed operating expense ID provided.",
      "INVALID_EXPENSE_ID",
      400
    );
  }

  const updated = await OperatingExpenseModel.findOneAndUpdate(
    { _id: expenseId, businessId, status: "UNPAID" },
    { $set: { status: "CANCELLED" } },
    { returnDocument: "after" }
  );

  if (updated) {
    await emitBusinessEvent({
      businessId,
      type: "LEDGER_UPDATED",
      payload: { entityType: "OperatingExpense", expenseId: String(updated._id), status: "CANCELLED" },
    });
    return formatExpense(updated);
  }

  const existing = await OperatingExpenseModel.findOne({
    _id: expenseId,
    businessId,
  }).lean();
  if (!existing) {
    throw new ServiceError(
      "Operating expense not found in the authorized business.",
      "EXPENSE_NOT_FOUND",
      404
    );
  }
  if (existing.status === "CANCELLED") {
    return formatExpense(existing);
  }
  throw new ServiceError(
    "Cannot cancel a PAID operating expense. Historical cash outflows must be preserved.",
    "CANNOT_CANCEL_PAID_EXPENSE",
    400
  );
}

/**
 * Lists OperatingExpenses with pagination, filtering, and DB-side aggregation summary.
 */
async function listOperatingExpenses({ businessId, query = {} }) {
  assertValidBusinessId(businessId);

  const page = parseStrictPositiveInt(query.page, 1, "page");
  const limit = parseStrictPositiveInt(query.limit, 10, "limit", 100);
  const skip = (page - 1) * limit;
  const now = new Date();
  const bizObjId = new mongoose.Types.ObjectId(String(businessId));

  const filter = { businessId: bizObjId };

  if (query.status !== undefined && String(query.status).trim() !== "") {
    const rawStatus = String(query.status).trim().toUpperCase();
    if (rawStatus === "OVERDUE") {
      filter.status = "UNPAID";
      filter.$or = [
        { dueDate: { $lt: now } },
        { dueDate: { $exists: false }, expenseDate: { $lt: now } },
      ];
    } else if (rawStatus !== "ALL") {
      if (!OPERATING_EXPENSE_STATUSES.includes(rawStatus)) {
        throw new ServiceError(
          `Invalid status filter '${rawStatus}'.`,
          "INVALID_STATUS_FILTER",
          400,
          { field: "status" }
        );
      }
      filter.status = rawStatus;
    }
  }

  if (query.category !== undefined && String(query.category).trim() !== "") {
    const cat = String(query.category).trim().toUpperCase();
    if (!EXPENSE_CATEGORIES.includes(cat)) {
      throw new ServiceError(
        `Invalid category filter '${cat}'.`,
        "INVALID_EXPENSE_CATEGORY",
        400,
        { field: "category" }
      );
    }
    filter.category = cat;
  }

  if (query.fromDate || query.toDate) {
    filter.expenseDate = {};
    if (query.fromDate) {
      filter.expenseDate.$gte = parseDateInput(query.fromDate, "fromDate");
    }
    if (query.toDate) {
      filter.expenseDate.$lte = parseDateInput(query.toDate, "toDate");
    }
  }

  if (typeof query.search === "string" && query.search.trim().length > 0) {
    const trimmed = query.search.trim();
    if (trimmed.length > 100) {
      throw new ServiceError(
        "Search query cannot exceed 100 characters.",
        "INVALID_SEARCH_QUERY",
        400,
        { field: "search" }
      );
    }
    const safePattern = new RegExp(escapeRegex(trimmed), "i");
    const searchOr = [
      { description: safePattern },
      { reference: safePattern },
      { notes: safePattern },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }

  const sort = parseSortParams(query, ALLOWED_EXPENSE_SORT_FIELDS, {
    expenseDate: -1,
    createdAt: -1,
    _id: -1,
  });

  const [docs, totalItems, statusAgg, categoryAgg] = await Promise.all([
    OperatingExpenseModel.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    OperatingExpenseModel.countDocuments(filter),
    OperatingExpenseModel.aggregate([
      { $match: { businessId: bizObjId } },
      {
        $group: {
          _id: "$status",
          totalPaise: { $sum: "$amount" },
          count: { $sum: 1 },
          overduePaise: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "UNPAID"] },
                    { $lt: [{ $ifNull: ["$dueDate", "$expenseDate"] }, now] },
                  ],
                },
                "$amount",
                0,
              ],
            },
          },
          overdueCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "UNPAID"] },
                    { $lt: [{ $ifNull: ["$dueDate", "$expenseDate"] }, now] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    OperatingExpenseModel.aggregate([
      { $match: { businessId: bizObjId, status: { $ne: "CANCELLED" } } },
      {
        $group: {
          _id: "$category",
          totalPaise: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalPaise: -1 } },
    ]),
  ]);

  const summary = {
    totalPaidPaise: 0,
    totalUnpaidPaise: 0,
    overdueUnpaidPaise: 0,
    overdueCount: 0,
    paidCount: 0,
    unpaidCount: 0,
    cancelledCount: 0,
    byCategory: categoryAgg.map((c) => ({
      category: c._id,
      totalPaise: c.totalPaise,
      count: c.count,
    })),
  };

  for (const row of statusAgg) {
    if (row._id === "PAID") {
      summary.totalPaidPaise = row.totalPaise;
      summary.paidCount = row.count;
    } else if (row._id === "UNPAID") {
      summary.totalUnpaidPaise = row.totalPaise;
      summary.unpaidCount = row.count;
      summary.overdueUnpaidPaise = row.overduePaise;
      summary.overdueCount = row.overdueCount;
    } else if (row._id === "CANCELLED") {
      summary.cancelledCount = row.count;
    }
  }

  const items = docs.map((d) => formatExpense(d, now));
  return {
    items,
    expenses: items,
    summary,
    pagination: buildPaginationMeta({ page, limit, totalItems }),
  };
}

module.exports = {
  createOperatingExpense,
  getOperatingExpenseById,
  updateOperatingExpense,
  payOperatingExpense,
  cancelOperatingExpense,
  listOperatingExpenses,
};
