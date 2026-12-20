const mongoose = require("mongoose");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const { SupplierModel } = require("../model/SupplierModel");
const { SUPPLIER_BILL_STATUSES } = require("../schemas/SupplierBillSchema");
const {
  computeDocumentTotals,
  isPositiveMinorUnits,
  isNonNegativeMinorUnits,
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
const {
  withDocumentLock,
  executeInTransaction,
} = require("../utils/transactionManager");
const {
  assertValidBusinessId,
  verifySupplierOwnership,
  verifySupplierBillOwnership,
} = require("./businessIntegrityService");
const { emitBusinessEvent } = require("./eventBusService");

const WRITABLE_BILL_FIELDS = new Set([
  "supplierId",
  "billNumber",
  "issueDate",
  "dueDate",
  "currency",
  "lineItems",
  "taxAmount",
  "subtotal",
  "totalAmount",
  "status",
  "notes",
]);

const WRITABLE_BILL_PAYMENT_FIELDS = new Set([
  "amount",
  "paymentDate",
  "method",
  "reference",
  "idempotencyKey",
  "notes",
]);

const ALLOWED_BILL_SORT_FIELDS = new Set([
  "issueDate",
  "dueDate",
  "billNumber",
  "totalAmount",
  "status",
  "createdAt",
  "updatedAt",
]);

function normalizeLineItemsForPersistence(lineItems, computedAmounts) {
  return lineItems.map((item, idx) => ({
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    amount: computedAmounts[idx],
    ...(item.hsnSac !== undefined ? { hsnSac: item.hsnSac } : {}),
    ...(item.gstRateBps !== undefined ? { gstRateBps: item.gstRateBps } : {}),
  }));
}

function formatSupplierBillWithSummary(
  billDoc,
  { amountPaidPaise = 0, paymentCount = 0, supplier = null, now = new Date() } = {}
) {
  const plain =
    typeof billDoc.toObject === "function" ? billDoc.toObject() : { ...billDoc };
  const totalAmountPaise = plain.totalAmount;
  const outstandingAmountPaise =
    plain.status === "CANCELLED"
      ? 0
      : Math.max(0, totalAmountPaise - amountPaidPaise);
  const isOverdue = Boolean(
    (plain.status === "RECEIVED" || plain.status === "PARTIALLY_PAID") &&
      outstandingAmountPaise > 0 &&
      plain.dueDate &&
      new Date(plain.dueDate).getTime() < now.getTime()
  );

  return {
    ...plain,
    totalAmountPaise,
    amountPaidPaise,
    outstandingAmountPaise,
    paymentCount,
    isOverdue,
    ...(supplier
      ? {
          supplier: {
            id: supplier._id,
            name: supplier.name,
            email: supplier.email,
            gstin: supplier.gstin,
            isActive: supplier.isActive,
          },
        }
      : {}),
  };
}

function validateHttpBillBodyKeys(body, { isUpdate = false } = {}) {
  const allowed = isUpdate
    ? new Set([
        "supplierId",
        "billNumber",
        "issueDate",
        "dueDate",
        "currency",
        "lineItems",
        "taxAmount",
        "subtotal",
        "totalAmount",
        "notes",
      ])
    : WRITABLE_BILL_FIELDS;
  assertAllowedBodyKeys(body, allowed, undefined, { requireNonEmpty: isUpdate });
}

function validateHttpBillPaymentBodyKeys(body) {
  assertAllowedBodyKeys(body, WRITABLE_BILL_PAYMENT_FIELDS);
}

/**
 * Creates a new business-scoped SupplierBill after verifying that `supplierId`
 * belongs to the exact same `businessId` and deriving authoritative server-side totals in paise.
 *
 * Initial status may only be "DRAFT" or "RECEIVED". Supplier bills cannot be created
 * directly as "PARTIALLY_PAID" or "PAID" without persisted SupplierBillPayment records.
 */
async function createSupplierBill(payload, options = {}) {
  const {
    businessId,
    supplierId,
    billNumber,
    issueDate,
    dueDate,
    currency = "INR",
    lineItems,
    taxAmount = 0,
    subtotal,
    totalAmount,
    status = "DRAFT",
    notes,
  } = payload || {};

  assertValidBusinessId(businessId);

  const normalizedStatus = String(status || "DRAFT")
    .trim()
    .toUpperCase();
  if (!["DRAFT", "RECEIVED"].includes(normalizedStatus)) {
    throw new ServiceError(
      `New supplier bills can only be created with status DRAFT or RECEIVED (received ${normalizedStatus}).`,
      "INVALID_INITIAL_BILL_STATUS",
      400
    );
  }

  await verifySupplierOwnership({
    businessId,
    supplierId,
    session: options.session || null,
    requireActive: true,
  });

  if (!Array.isArray(lineItems) || lineItems.length === 0) {
    throw new ServiceError(
      "Supplier bill must contain at least one line item.",
      "EMPTY_LINE_ITEMS",
      400
    );
  }

  if (!isNonNegativeMinorUnits(taxAmount)) {
    throw new ServiceError(
      "taxAmount must be a non-negative integer in minor units (paise).",
      "INVALID_TAX_AMOUNT",
      400
    );
  }

  let totals;
  try {
    totals = computeDocumentTotals(lineItems, taxAmount);
  } catch (err) {
    throw new ServiceError(err.message, "INVALID_MONETARY_TOTALS", 400);
  }

  const normalizedLineItems = normalizeLineItemsForPersistence(
    lineItems,
    totals.lineItemAmounts
  );

  const billDoc = new SupplierBillModel({
    businessId,
    supplierId,
    billNumber,
    issueDate,
    dueDate,
    currency,
    lineItems: normalizedLineItems,
    subtotal: subtotal !== undefined ? subtotal : totals.subtotal,
    taxAmount: totals.taxAmount,
    totalAmount: totalAmount !== undefined ? totalAmount : totals.totalAmount,
    status: normalizedStatus,
    notes,
  });

  await billDoc.validate();
  await billDoc.save(options.session ? { session: options.session } : undefined);
  if (!options.session) {
    await emitBusinessEvent({
      businessId,
      type: "LEDGER_UPDATED",
      payload: { entityType: "SupplierBill", supplierBillId: String(billDoc._id) },
    });
  }
  return billDoc;
}

/**
 * Updates an existing DRAFT supplier bill scoped to the authorized business.
 */
async function updateDraftSupplierBill(
  { businessId, supplierBillId, body },
  options = {}
) {
  validateHttpBillBodyKeys(body, { isUpdate: true });

  const bill = await verifySupplierBillOwnership({
    businessId,
    supplierBillId,
    session: options.session || null,
  });

  if (bill.status !== "DRAFT") {
    throw new ServiceError(
      `Only DRAFT supplier bills can be edited (current status: ${bill.status}).`,
      "BILL_NOT_EDITABLE",
      400
    );
  }

  if (body.supplierId !== undefined) {
    await verifySupplierOwnership({
      businessId,
      supplierId: body.supplierId,
      session: options.session || null,
      requireActive: true,
    });
    bill.supplierId = body.supplierId;
  }

  if (body.billNumber !== undefined) bill.billNumber = body.billNumber;
  if (body.issueDate !== undefined) {
    bill.issueDate = parseDateInput(body.issueDate, "issueDate");
  }
  if (body.dueDate !== undefined) {
    bill.dueDate = parseDateInput(body.dueDate, "dueDate");
  }
  if (body.currency !== undefined) bill.currency = body.currency;
  if (body.notes !== undefined) bill.notes = body.notes;

  const nextLineItems =
    body.lineItems !== undefined ? body.lineItems : bill.lineItems;
  const nextTax =
    body.taxAmount !== undefined ? body.taxAmount : bill.taxAmount;

  if (!Array.isArray(nextLineItems) || nextLineItems.length === 0) {
    throw new ServiceError(
      "Supplier bill must contain at least one line item.",
      "EMPTY_LINE_ITEMS",
      400
    );
  }

  let totals;
  try {
    totals = computeDocumentTotals(nextLineItems, nextTax);
  } catch (err) {
    throw new ServiceError(err.message, "INVALID_MONETARY_TOTALS", 400);
  }

  bill.lineItems = normalizeLineItemsForPersistence(
    nextLineItems,
    totals.lineItemAmounts
  );
  bill.subtotal = body.subtotal !== undefined ? body.subtotal : totals.subtotal;
  bill.taxAmount = totals.taxAmount;
  bill.totalAmount =
    body.totalAmount !== undefined ? body.totalAmount : totals.totalAmount;

  await bill.validate();
  await bill.save(options.session ? { session: options.session } : undefined);
  if (!options.session) {
    await emitBusinessEvent({
      businessId,
      type: "LEDGER_UPDATED",
      payload: { entityType: "SupplierBill", supplierBillId: String(bill._id) },
    });
  }
  return bill;
}

/**
 * Transitions a DRAFT supplier bill to RECEIVED status within the authorized business.
 */
async function receiveSupplierBill({ businessId, supplierBillId }, options = {}) {
  const bill = await verifySupplierBillOwnership({
    businessId,
    supplierBillId,
    session: options.session || null,
  });

  if (bill.status === "CANCELLED") {
    throw new ServiceError(
      "Cannot receive a cancelled supplier bill.",
      "BILL_CANCELLED",
      400
    );
  }

  if (bill.status !== "DRAFT") {
    throw new ServiceError(
      `Only DRAFT supplier bills can transition to RECEIVED (current status: ${bill.status}).`,
      "INVALID_STATUS_TRANSITION",
      400
    );
  }

  bill.status = "RECEIVED";
  await bill.save(options.session ? { session: options.session } : undefined);
  if (!options.session) {
    await emitBusinessEvent({
      businessId,
      type: "LEDGER_UPDATED",
      payload: { entityType: "SupplierBill", supplierBillId: String(bill._id), status: "RECEIVED" },
    });
  }
  return bill;
}

/**
 * Calculates authoritative payment totals for a supplier bill from persisted SupplierBillPayment records.
 */
async function getSupplierBillPaymentSummary(
  { businessId, supplierBillId },
  options = {}
) {
  const session = options.session || null;
  const bill = await verifySupplierBillOwnership({
    businessId,
    supplierBillId,
    session,
  });

  const paymentsQuery = SupplierBillPaymentModel.find({
    businessId,
    supplierBillId: bill._id,
  }).sort({ paymentDate: 1, createdAt: 1 });
  if (session) paymentsQuery.session(session);

  const payments = await paymentsQuery;

  let amountPaidPaise = 0;
  for (const p of payments) {
    amountPaidPaise += p.amount;
  }

  const outstandingAmountPaise =
    bill.status === "CANCELLED"
      ? 0
      : Math.max(0, bill.totalAmount - amountPaidPaise);

  return {
    supplierBill: bill,
    payments,
    totalAmountPaise: bill.totalAmount,
    amountPaidPaise,
    outstandingAmountPaise,
    paymentCount: payments.length,
  };
}

/**
 * Retrieves full supplier bill details, supplier summary, payment history, and derived balances.
 */
async function getSupplierBillById({ businessId, supplierBillId }, options = {}) {
  const summary = await getSupplierBillPaymentSummary(
    { businessId, supplierBillId },
    options
  );
  const supplier = await SupplierModel.findOne({
    _id: summary.supplierBill.supplierId,
    businessId,
  }).lean();

  const formattedBill = formatSupplierBillWithSummary(summary.supplierBill, {
    amountPaidPaise: summary.amountPaidPaise,
    paymentCount: summary.paymentCount,
    supplier,
  });

  return {
    supplierBill: formattedBill,
    supplier: formattedBill.supplier || null,
    payments: summary.payments,
    totalAmountPaise: summary.totalAmountPaise,
    amountPaidPaise: summary.amountPaidPaise,
    outstandingAmountPaise: summary.outstandingAmountPaise,
    paymentCount: summary.paymentCount,
  };
}

/**
 * Lists business-scoped supplier bills using DB-side aggregations for payable KPIs
 * and batched payment/supplier lookups for the active page only.
 */
async function listSupplierBills({ businessId, query = {} }) {
  assertValidBusinessId(businessId);

  const page = parseStrictPositiveInt(query.page, 1, "page");
  const limit = parseStrictPositiveInt(query.limit, 10, "limit", 100);
  const skip = (page - 1) * limit;
  const now = new Date();
  const bizObjId = new mongoose.Types.ObjectId(String(businessId));

  const filter = { businessId: bizObjId };

  if (query.supplierId !== undefined && String(query.supplierId).trim() !== "") {
    const sid = String(query.supplierId).trim();
    if (!isValidObjectId(sid)) {
      throw new ServiceError(
        "Malformed supplierId filter parameter.",
        "INVALID_SUPPLIER_ID",
        400,
        { field: "supplierId" }
      );
    }
    filter.supplierId = new mongoose.Types.ObjectId(sid);
  }

  if (query.status !== undefined && String(query.status).trim() !== "") {
    const rawStatus = String(query.status).trim().toUpperCase();
    if (rawStatus === "OVERDUE") {
      filter.status = { $in: ["RECEIVED", "PARTIALLY_PAID"] };
      filter.dueDate = { $lt: now };
    } else if (rawStatus !== "ALL") {
      if (!SUPPLIER_BILL_STATUSES.includes(rawStatus)) {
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

  if (query.fromDate || query.toDate) {
    filter.issueDate = {};
    if (query.fromDate) {
      filter.issueDate.$gte = parseDateInput(query.fromDate, "fromDate");
    }
    if (query.toDate) {
      filter.issueDate.$lte = parseDateInput(query.toDate, "toDate");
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
    filter.$or = [{ billNumber: safePattern }, { notes: safePattern }];
  }

  const sort = parseSortParams(query, ALLOWED_BILL_SORT_FIELDS, {
    issueDate: -1,
    createdAt: -1,
    _id: -1,
  });

  // Run paged query, count, and DB-side KPI aggregation in parallel
  const [billDocs, totalItems, kpiAgg] = await Promise.all([
    SupplierBillModel.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    SupplierBillModel.countDocuments(filter),
    SupplierBillModel.aggregate([
      { $match: { businessId: bizObjId } },
      {
        $lookup: {
          from: SupplierBillPaymentModel.collection.name,
          let: { billId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$businessId", bizObjId] },
                    { $eq: ["$supplierBillId", "$$billId"] },
                  ],
                },
              },
            },
            { $group: { _id: null, paid: { $sum: "$amount" } } },
          ],
          as: "paymentStats",
        },
      },
      {
        $addFields: {
          paidPaise: {
            $ifNull: [{ $arrayElemAt: ["$paymentStats.paid", 0] }, 0],
          },
        },
      },
      {
        $addFields: {
          outstandingPaise: {
            $cond: [
              { $eq: ["$status", "CANCELLED"] },
              0,
              { $max: [0, { $subtract: ["$totalAmount", "$paidPaise"] }] },
            ],
          },
        },
      },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          billedPaise: { $sum: "$totalAmount" },
          paidPaise: { $sum: "$paidPaise" },
          outstandingPaise: { $sum: "$outstandingPaise" },
          overdueCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $in: ["$status", ["RECEIVED", "PARTIALLY_PAID"]] },
                    { $gt: ["$outstandingPaise", 0] },
                    { $lt: ["$dueDate", now] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          overdueAmountPaise: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $in: ["$status", ["RECEIVED", "PARTIALLY_PAID"]] },
                    { $gt: ["$outstandingPaise", 0] },
                    { $lt: ["$dueDate", now] },
                  ],
                },
                "$outstandingPaise",
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const summary = {
    totalBilledPaise: 0,
    totalPaidPaise: 0,
    totalOutstandingPaise: 0,
    overdueAmountPaise: 0,
    overdueCount: 0,
    draftCount: 0,
    receivedCount: 0,
    partiallyPaidCount: 0,
    paidCount: 0,
    cancelledCount: 0,
  };

  for (const row of kpiAgg) {
    if (row._id === "DRAFT") {
      summary.draftCount = row.count;
    } else if (row._id === "CANCELLED") {
      summary.cancelledCount = row.count;
    } else {
      summary.totalBilledPaise += row.billedPaise;
      summary.totalPaidPaise += row.paidPaise;
      summary.totalOutstandingPaise += row.outstandingPaise;
      summary.overdueCount += row.overdueCount;
      summary.overdueAmountPaise += row.overdueAmountPaise;
      if (row._id === "RECEIVED") summary.receivedCount = row.count;
      if (row._id === "PARTIALLY_PAID") summary.partiallyPaidCount = row.count;
      if (row._id === "PAID") summary.paidCount = row.count;
    }
  }

  // Batch fetch payments & suppliers ONLY for the current page's bills
  const pageBillIds = billDocs.map((d) => d._id);
  const pageSupplierIds = Array.from(
    new Set(billDocs.map((d) => String(d.supplierId)))
  );

  const [pagePaymentStats, suppliers] = await Promise.all([
    pageBillIds.length > 0
      ? SupplierBillPaymentModel.aggregate([
          {
            $match: {
              businessId: bizObjId,
              supplierBillId: { $in: pageBillIds },
            },
          },
          {
            $group: {
              _id: "$supplierBillId",
              amountPaidPaise: { $sum: "$amount" },
              paymentCount: { $sum: 1 },
            },
          },
        ])
      : [],
    pageSupplierIds.length > 0
      ? SupplierModel.find({
          businessId,
          _id: { $in: pageSupplierIds },
        }).lean()
      : [],
  ]);

  const paymentMap = new Map(
    pagePaymentStats.map((s) => [String(s._id), s])
  );
  const supplierMap = new Map(suppliers.map((s) => [String(s._id), s]));

  const supplierBills = billDocs.map((doc) => {
    const stat = paymentMap.get(String(doc._id));
    return formatSupplierBillWithSummary(doc, {
      amountPaidPaise: stat ? stat.amountPaidPaise : 0,
      paymentCount: stat ? stat.paymentCount : 0,
      supplier: supplierMap.get(String(doc.supplierId)) || null,
      now,
    });
  });

  return {
    supplierBills,
    items: supplierBills,
    summary,
    pagination: buildPaginationMeta({ page, limit, totalItems }),
  };
}

/**
 * Cancels a supplier bill if and only if no SupplierBillPayment records exist against it.
 */
async function cancelSupplierBill({ businessId, supplierBillId }, options = {}) {
  const lockKey = `supplierBill:${String(supplierBillId)}`;

  return withDocumentLock(lockKey, async () => {
    const summary = await getSupplierBillPaymentSummary(
      { businessId, supplierBillId },
      options
    );
    const { supplierBill, amountPaidPaise, paymentCount } = summary;

    if (supplierBill.status === "CANCELLED") {
      return supplierBill;
    }

    if (paymentCount > 0 || amountPaidPaise > 0) {
      throw new ServiceError(
        "Cannot cancel a supplier bill that already has recorded payments. Historical payment records must be preserved.",
        "CANNOT_CANCEL_PAID_OR_PARTIAL_BILL",
        400
      );
    }

    const updated = await SupplierBillModel.findOneAndUpdate(
      {
        _id: supplierBill._id,
        businessId,
        status: { $in: ["DRAFT", "RECEIVED"] },
      },
      {
        $set: { status: "CANCELLED" },
        $inc: { __v: 1 },
      },
      {
        returnDocument: "after",
        session: options.session || undefined,
      }
    );

    if (!updated) {
      const latest = await SupplierBillModel.findOne({
        _id: supplierBill._id,
        businessId,
      });
      if (latest && latest.status === "CANCELLED") return latest;
      throw new ServiceError(
        "Cannot cancel a supplier bill that already has recorded payments.",
        "CANNOT_CANCEL_PAID_OR_PARTIAL_BILL",
        400
      );
    }

    if (!options.session) {
      await emitBusinessEvent({
        businessId,
        type: "LEDGER_UPDATED",
        payload: { entityType: "SupplierBill", supplierBillId: String(updated._id), status: "CANCELLED" },
      });
    }

    return updated;
  });
}

/**
 * Records a partial or full SupplierBillPayment inside an atomic transaction,
 * per-document lock, optimistic concurrency check, and optional idempotency key replay.
 */
async function recordSupplierBillPayment(payload, options = {}) {
  const {
    businessId,
    supplierBillId,
    amount,
    paymentDate,
    method = "BANK_TRANSFER",
    reference,
    idempotencyKey,
    notes,
  } = payload || {};

  assertValidBusinessId(businessId);

  if (!isPositiveMinorUnits(amount)) {
    throw new ServiceError(
      "Supplier bill payment amount must be a strictly positive integer in minor units (paise).",
      "INVALID_PAYMENT_AMOUNT",
      400
    );
  }

  const normalizedIdem =
    typeof idempotencyKey === "string" && idempotencyKey.trim().length > 0
      ? idempotencyKey.trim()
      : undefined;

  const lockKey = `supplierBill:${String(supplierBillId)}`;

  return withDocumentLock(lockKey, async () => {
    const paymentResult = await executeInTransaction(async (session, txContext) => {
      const bill = await verifySupplierBillOwnership({
        businessId,
        supplierBillId,
        session,
      });

      if (normalizedIdem) {
        const existingIdemQuery = SupplierBillPaymentModel.findOne({
          businessId,
          idempotencyKey: normalizedIdem,
        });
        if (session) existingIdemQuery.session(session);
        const existingPayment = await existingIdemQuery;

        if (existingPayment) {
          if (String(existingPayment.supplierBillId) !== String(bill._id)) {
            throw new ServiceError(
              "Idempotency key has already been used for a different supplier bill.",
              "IDEMPOTENCY_KEY_CONFLICT",
              409
            );
          }

          const allPaymentsQuery = SupplierBillPaymentModel.find({
            businessId,
            supplierBillId: bill._id,
          });
          if (session) allPaymentsQuery.session(session);
          const allPayments = await allPaymentsQuery;
          const totalPaid = allPayments.reduce((acc, p) => acc + p.amount, 0);

          return {
            payment: existingPayment,
            supplierBill: bill,
            amountPaidPaise: totalPaid,
            outstandingAmountPaise: Math.max(0, bill.totalAmount - totalPaid),
            isIdempotentReplay: true,
          };
        }
      }

      if (bill.status === "CANCELLED") {
        throw new ServiceError(
          "Cannot record a payment against a CANCELLED supplier bill.",
          "BILL_CANCELLED",
          400
        );
      }

      if (bill.status === "DRAFT") {
        throw new ServiceError(
          "Cannot record a payment against a DRAFT supplier bill. Mark the bill as RECEIVED first.",
          "BILL_NOT_RECEIVED",
          400
        );
      }

      const paymentsQuery = SupplierBillPaymentModel.find({
        businessId,
        supplierBillId: bill._id,
      });
      if (session) paymentsQuery.session(session);
      const existingPayments = await paymentsQuery;

      let paidSoFarPaise = 0;
      for (const p of existingPayments) {
        paidSoFarPaise += p.amount;
      }

      const outstandingPaise = bill.totalAmount - paidSoFarPaise;

      if (outstandingPaise <= 0 || bill.status === "PAID") {
        throw new ServiceError(
          "Supplier bill is already fully paid. No further payments can be recorded.",
          "BILL_ALREADY_PAID",
          400
        );
      }

      if (amount > outstandingPaise) {
        throw new ServiceError(
          `Overpayment rejected: payment amount (${amount} paise) exceeds remaining supplier bill outstanding balance (${outstandingPaise} paise).`,
          "OVERPAYMENT_REJECTED",
          400,
          {
            attemptedAmountPaise: amount,
            outstandingAmountPaise: outstandingPaise,
            billTotalPaise: bill.totalAmount,
            alreadyPaidPaise: paidSoFarPaise,
          }
        );
      }

      const payment = new SupplierBillPaymentModel({
        businessId,
        supplierBillId: bill._id,
        amount,
        paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
        method,
        reference,
        idempotencyKey: normalizedIdem,
        notes,
      });

      await payment.validate();
      await payment.save(session ? { session } : undefined);

      txContext.registerCompensation(async () => {
        await SupplierBillPaymentModel.deleteOne({ _id: payment._id });
      });

      if (typeof options.beforeParentUpdateHook === "function") {
        await options.beforeParentUpdateHook({
          supplierBill: bill,
          payment,
          session,
        });
      }

      const newPaidTotalPaise = paidSoFarPaise + amount;
      const newOutstandingPaise = bill.totalAmount - newPaidTotalPaise;
      const nextStatus = newOutstandingPaise === 0 ? "PAID" : "PARTIALLY_PAID";

      const updatedBill = await SupplierBillModel.findOneAndUpdate(
        {
          _id: bill._id,
          businessId,
          __v: bill.__v,
          status: { $in: ["RECEIVED", "PARTIALLY_PAID"] },
        },
        {
          $set: { status: nextStatus },
          $inc: { __v: 1 },
        },
        {
          returnDocument: "after",
          session: session || undefined,
        }
      );

      if (!updatedBill) {
        throw new ServiceError(
          "Concurrent supplier bill modification detected. Payment aborted to prevent balance inconsistency.",
          "CONCURRENT_PAYMENT_CONFLICT",
          409
        );
      }

      return {
        payment,
        supplierBill: updatedBill,
        amountPaidPaise: newPaidTotalPaise,
        outstandingAmountPaise: newOutstandingPaise,
        isIdempotentReplay: false,
      };
    }, options);
    if (!options.session && paymentResult && !paymentResult.isIdempotentReplay) {
      await emitBusinessEvent({
        businessId,
        type: "LEDGER_UPDATED",
        payload: {
          entityType: "SupplierBillPayment",
          supplierBillId: String(supplierBillId),
          amountPaise: amount,
        },
      });
    }
    return paymentResult;
  });
}

module.exports = {
  validateHttpBillBodyKeys,
  validateHttpBillPaymentBodyKeys,
  formatSupplierBillWithSummary,
  createSupplierBill,
  updateDraftSupplierBill,
  receiveSupplierBill,
  cancelSupplierBill,
  getSupplierBillPaymentSummary,
  getSupplierBillById,
  listSupplierBills,
  recordSupplierBillPayment,
};
