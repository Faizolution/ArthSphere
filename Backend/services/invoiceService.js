const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { CustomerModel } = require("../model/CustomerModel");
const { INVOICE_STATUSES } = require("../schemas/InvoiceSchema");
const {
  SUPPORTED_CURRENCIES,
  PAYMENT_METHODS,
  computeDocumentTotals,
  isPositiveMinorUnits,
  isNonNegativeMinorUnits,
  isPositiveQuantity,
  isValidDate,
  isValidObjectId,
} = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");
const {
  withDocumentLock,
  executeInTransaction,
} = require("../utils/transactionManager");
const {
  assertValidBusinessId,
  verifyCustomerOwnership,
  verifyInvoiceOwnership,
} = require("./businessIntegrityService");
const { emitBusinessEvent } = require("./eventBusService");

const WRITABLE_INVOICE_FIELDS = new Set([
  "customerId",
  "invoiceNumber",
  "issueDate",
  "dueDate",
  "currency",
  "lineItems",
  "discountAmount",
  "taxAmount",
  "subtotal",
  "totalAmount",
  "status",
  "notes",
]);

const IMMUTABLE_INVOICE_FIELDS = new Set([
  "_id",
  "id",
  "businessId",
  "createdAt",
  "updatedAt",
  "__v",
]);

const WRITABLE_PAYMENT_FIELDS = new Set([
  "amount",
  "paymentDate",
  "method",
  "reference",
  "idempotencyKey",
  "notes",
]);

const ALLOWED_INVOICE_SORT_FIELDS = new Set([
  "issueDate",
  "dueDate",
  "invoiceNumber",
  "totalAmount",
  "status",
  "createdAt",
  "updatedAt",
]);

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseDateInput(val, fieldName) {
  if (val instanceof Date) {
    if (!isValidDate(val)) {
      throw new ServiceError(
        `Valid ${fieldName} is required.`,
        "INVALID_INVOICE_DATES",
        400,
        { field: fieldName }
      );
    }
    return val;
  }
  if (typeof val === "string" || typeof val === "number") {
    const parsed = new Date(val);
    if (isValidDate(parsed)) {
      return parsed;
    }
  }
  throw new ServiceError(
    `Valid ${fieldName} is required.`,
    "INVALID_INVOICE_DATES",
    400,
    { field: fieldName }
  );
}

function parseStrictPositiveInt(rawVal, defaultValue, paramName, maxValue = null) {
  if (rawVal === undefined) {
    return defaultValue;
  }
  if (
    typeof rawVal === "boolean" ||
    rawVal === null ||
    Array.isArray(rawVal) ||
    (typeof rawVal === "string" && !/^\d+$/.test(rawVal.trim()))
  ) {
    throw new ServiceError(
      maxValue
        ? `Query parameter '${paramName}' must be an integer between 1 and ${maxValue}.`
        : `Query parameter '${paramName}' must be a positive integer.`,
      "INVALID_PAGINATION",
      400,
      { field: paramName }
    );
  }

  const parsed = Number(rawVal);
  if (!Number.isInteger(parsed) || parsed < 1 || (maxValue && parsed > maxValue)) {
    throw new ServiceError(
      maxValue
        ? `Query parameter '${paramName}' must be an integer between 1 and ${maxValue}.`
        : `Query parameter '${paramName}' must be a positive integer.`,
      "INVALID_PAGINATION",
      400,
      { field: paramName }
    );
  }
  return parsed;
}

/**
 * Validates raw HTTP request body keys for invoice create/update endpoints.
 */
function validateHttpInvoiceBodyKeys(body, { isUpdate = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ServiceError(
      "Request body must be a valid JSON object.",
      "INVALID_PAYLOAD",
      400
    );
  }

  const keys = Object.keys(body);
  if (isUpdate && keys.length === 0) {
    throw new ServiceError(
      "At least one writable field must be provided for invoice update.",
      "EMPTY_UPDATE_PAYLOAD",
      400
    );
  }

  for (const key of keys) {
    if (IMMUTABLE_INVOICE_FIELDS.has(key)) {
      throw new ServiceError(
        `Field '${key}' is immutable and cannot be set or modified.`,
        "IMMUTABLE_FIELD_FORBIDDEN",
        400,
        { field: key }
      );
    }
    if (!WRITABLE_INVOICE_FIELDS.has(key)) {
      throw new ServiceError(
        `Unexpected field '${key}' is not allowed on invoice payload.`,
        "UNEXPECTED_FIELD_REJECTED",
        400,
        { field: key }
      );
    }
  }
}

/**
 * Validates raw HTTP request body keys for payment receipt recording.
 */
function validateHttpPaymentBodyKeys(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ServiceError(
      "Request body must be a valid JSON object.",
      "INVALID_PAYLOAD",
      400
    );
  }

  for (const key of Object.keys(body)) {
    if (IMMUTABLE_INVOICE_FIELDS.has(key) || key === "invoiceId") {
      throw new ServiceError(
        `Field '${key}' is immutable and cannot be set in payment body.`,
        "IMMUTABLE_FIELD_FORBIDDEN",
        400,
        { field: key }
      );
    }
    if (!WRITABLE_PAYMENT_FIELDS.has(key)) {
      throw new ServiceError(
        `Unexpected field '${key}' is not allowed on payment receipt payload.`,
        "UNEXPECTED_FIELD_REJECTED",
        400,
        { field: key }
      );
    }
  }
}

/**
 * Validates line items and computes authoritative totals in integer minor units (paise).
 * Rejects any client-supplied line-item amount, subtotal, or totalAmount that does not
 * match the server-calculated values.
 */
function validateAndComputeAuthoritativeTotals({
  lineItems,
  discountAmount = 0,
  taxAmount = 0,
  clientSubtotal,
  clientTotalAmount,
}) {
  if (!Array.isArray(lineItems) || lineItems.length === 0) {
    throw new ServiceError(
      "Invoice must contain at least one line item.",
      "EMPTY_LINE_ITEMS",
      400,
      { field: "lineItems" }
    );
  }

  for (let i = 0; i < lineItems.length; i++) {
    const item = lineItems[i];
    if (!item || typeof item !== "object") {
      throw new ServiceError(
        `Line item at index ${i} must be a valid object.`,
        "INVALID_LINE_ITEM",
        400,
        { field: `lineItems.${i}` }
      );
    }
    if (
      typeof item.description !== "string" ||
      item.description.trim().length === 0 ||
      item.description.trim().length > 300
    ) {
      throw new ServiceError(
        `Line item ${i + 1} description is required and cannot exceed 300 characters.`,
        "INVALID_LINE_ITEM",
        400,
        { field: `lineItems.${i}.description` }
      );
    }
    if (!isPositiveQuantity(item.quantity)) {
      throw new ServiceError(
        `Line item ${i + 1} quantity must be a strictly positive number (max 4 decimal places).`,
        "INVALID_LINE_ITEM",
        400,
        { field: `lineItems.${i}.quantity` }
      );
    }
    if (!isNonNegativeMinorUnits(item.unitPrice)) {
      throw new ServiceError(
        `Line item ${i + 1} unitPrice must be a non-negative integer in minor units (paise).`,
        "INVALID_LINE_ITEM",
        400,
        { field: `lineItems.${i}.unitPrice` }
      );
    }
  }

  if (!isNonNegativeMinorUnits(discountAmount)) {
    throw new ServiceError(
      "discountAmount must be a non-negative integer in minor units (paise).",
      "INVALID_DISCOUNT_AMOUNT",
      400,
      { field: "discountAmount" }
    );
  }

  if (!isNonNegativeMinorUnits(taxAmount)) {
    throw new ServiceError(
      "taxAmount must be a non-negative integer in minor units (paise).",
      "INVALID_TAX_AMOUNT",
      400,
      { field: "taxAmount" }
    );
  }

  let totals;
  try {
    totals = computeDocumentTotals(lineItems, taxAmount, discountAmount);
  } catch (err) {
    throw new ServiceError(err.message, "INVALID_MONETARY_TOTALS", 400);
  }

  for (let i = 0; i < lineItems.length; i++) {
    const item = lineItems[i];
    if (
      item.amount !== undefined &&
      item.amount !== null &&
      item.amount !== totals.lineItemAmounts[i]
    ) {
      throw new ServiceError(
        `Line item ${i + 1} amount (${item.amount}) does not match authoritative quantity * unitPrice (${totals.lineItemAmounts[i]}).`,
        "INVALID_MONETARY_TOTALS",
        400,
        { field: `lineItems.${i}.amount` }
      );
    }
  }

  if (
    clientSubtotal !== undefined &&
    clientSubtotal !== null &&
    clientSubtotal !== totals.subtotal
  ) {
    throw new ServiceError(
      `Client-supplied subtotal (${clientSubtotal}) does not match authoritative subtotal (${totals.subtotal}).`,
      "INVALID_MONETARY_TOTALS",
      400,
      { field: "subtotal" }
    );
  }

  if (
    clientTotalAmount !== undefined &&
    clientTotalAmount !== null &&
    clientTotalAmount !== totals.totalAmount
  ) {
    throw new ServiceError(
      `Client-supplied totalAmount (${clientTotalAmount}) does not match authoritative totalAmount (${totals.totalAmount}).`,
      "INVALID_MONETARY_TOTALS",
      400,
      { field: "totalAmount" }
    );
  }

  const normalizedLineItems = lineItems.map((item, idx) => ({
    description: item.description.trim(),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    amount: totals.lineItemAmounts[idx],
  }));

  return {
    totals,
    normalizedLineItems,
  };
}

function handleInvoicePersistenceError(err) {
  if (err instanceof ServiceError) {
    throw err;
  }

  if (err && err.code === 11000) {
    throw new ServiceError(
      "An invoice with this invoiceNumber already exists in your business.",
      "DUPLICATE_INVOICE_NUMBER",
      409,
      { field: "invoiceNumber" }
    );
  }

  if (err && err.name === "ValidationError" && err.errors) {
    const firstKey = Object.keys(err.errors)[0];
    const firstMsg = err.errors[firstKey]?.message || "Invalid invoice data.";
    throw new ServiceError(firstMsg, "VALIDATION_FAILED", 400, {
      field: firstKey,
    });
  }

  throw err;
}

/**
 * Computes derived receivable metrics and overdue state for an invoice document.
 */
function formatInvoiceWithSummary(
  invoiceDoc,
  { amountReceivedPaise = 0, receiptCount = 0, customer = null, now = new Date() } = {}
) {
  const plain =
    typeof invoiceDoc.toObject === "function"
      ? invoiceDoc.toObject()
      : { ...invoiceDoc };

  const discountAmountPaise = plain.discountAmount || 0;
  const outstandingAmountPaise =
    plain.status === "CANCELLED"
      ? 0
      : Math.max(0, plain.totalAmount - amountReceivedPaise);

  const dueTime = plain.dueDate ? new Date(plain.dueDate).getTime() : null;
  const isOverdue = Boolean(
    (plain.status === "ISSUED" || plain.status === "PARTIALLY_PAID") &&
      outstandingAmountPaise > 0 &&
      dueTime !== null &&
      dueTime < now.getTime()
  );

  const displayStatus = isOverdue ? "OVERDUE" : plain.status;

  return {
    ...plain,
    discountAmount: discountAmountPaise,
    amountReceivedPaise,
    outstandingAmountPaise,
    receiptCount,
    isOverdue,
    displayStatus,
    customer: customer
      ? {
          _id: customer._id,
          name: customer.name,
          contactPerson: customer.contactPerson,
          email: customer.email,
          phone: customer.phone,
          gstin: customer.gstin,
          city: customer.city,
          state: customer.state,
          isActive: customer.isActive,
        }
      : undefined,
  };
}

/**
 * Creates a new business-scoped customer invoice after verifying that `customerId`
 * belongs to the exact same `businessId` and is active, and deriving authoritative
 * server-side totals in paise.
 *
 * Initial status may only be "DRAFT" or "ISSUED". Invoices cannot be created directly
 * as "PARTIALLY_PAID" or "PAID" without persisted PaymentReceipt records.
 */
async function createInvoice(payload, options = {}) {
  const {
    businessId,
    customerId,
    invoiceNumber,
    issueDate,
    dueDate,
    currency = "INR",
    lineItems,
    discountAmount = 0,
    taxAmount = 0,
    subtotal: clientSubtotal,
    totalAmount: clientTotalAmount,
    status = "DRAFT",
    notes,
  } = payload || {};

  assertValidBusinessId(businessId);

  if (
    typeof invoiceNumber !== "string" ||
    invoiceNumber.trim().length === 0 ||
    invoiceNumber.trim().length > 64
  ) {
    throw new ServiceError(
      "Invoice number is required and cannot exceed 64 characters.",
      "INVALID_INVOICE_NUMBER",
      400,
      { field: "invoiceNumber" }
    );
  }
  const normalizedInvoiceNumber = invoiceNumber.trim().toUpperCase();

  const parsedIssueDate = parseDateInput(issueDate, "issueDate");
  const parsedDueDate = parseDateInput(dueDate, "dueDate");
  if (parsedDueDate.getTime() < parsedIssueDate.getTime()) {
    throw new ServiceError(
      "Invoice dueDate cannot be earlier than issueDate.",
      "INVALID_INVOICE_DATES",
      400,
      { field: "dueDate" }
    );
  }

  const normalizedCurrency = String(currency || "INR")
    .trim()
    .toUpperCase();
  if (!SUPPORTED_CURRENCIES.includes(normalizedCurrency)) {
    throw new ServiceError(
      `Currency '${normalizedCurrency}' is not supported.`,
      "INVALID_CURRENCY",
      400,
      { field: "currency" }
    );
  }

  const normalizedStatus = String(status || "DRAFT")
    .trim()
    .toUpperCase();
  if (!["DRAFT", "ISSUED"].includes(normalizedStatus)) {
    throw new ServiceError(
      `New invoices can only be created with status DRAFT or ISSUED (received ${normalizedStatus}).`,
      "INVALID_INITIAL_INVOICE_STATUS",
      400,
      { field: "status" }
    );
  }

  if (notes !== undefined && notes !== null) {
    if (typeof notes !== "string" || notes.trim().length > 1000) {
      throw new ServiceError(
        "Notes must be a string not exceeding 1000 characters.",
        "VALIDATION_FAILED",
        400,
        { field: "notes" }
      );
    }
  }

  // Verify referenced Customer belongs to the same business and is active for new invoices
  await verifyCustomerOwnership({
    businessId,
    customerId,
    session: options.session || null,
    requireActive: true,
  });

  const { totals, normalizedLineItems } = validateAndComputeAuthoritativeTotals({
    lineItems,
    discountAmount,
    taxAmount,
    clientSubtotal,
    clientTotalAmount,
  });

  // Check duplicate invoiceNumber within business
  const existingDup = await InvoiceModel.findOne({
    businessId,
    invoiceNumber: normalizedInvoiceNumber,
  }).select("_id");
  if (existingDup) {
    throw new ServiceError(
      `An invoice with number '${normalizedInvoiceNumber}' already exists in your business.`,
      "DUPLICATE_INVOICE_NUMBER",
      409,
      { field: "invoiceNumber" }
    );
  }

  try {
    const invoiceDoc = new InvoiceModel({
      businessId,
      customerId,
      invoiceNumber: normalizedInvoiceNumber,
      issueDate: parsedIssueDate,
      dueDate: parsedDueDate,
      currency: normalizedCurrency,
      lineItems: normalizedLineItems,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      taxAmount: totals.taxAmount,
      totalAmount: totals.totalAmount,
      status: normalizedStatus,
      notes: typeof notes === "string" && notes.trim() ? notes.trim() : undefined,
    });

    await invoiceDoc.validate();
    await invoiceDoc.save(
      options.session ? { session: options.session } : undefined
    );
    if (!options.session) {
      await emitBusinessEvent({
        businessId,
        type: "LEDGER_UPDATED",
        payload: { entityType: "Invoice", invoiceId: String(invoiceDoc._id) },
      });
    }
    return invoiceDoc;
  } catch (err) {
    handleInvoicePersistenceError(err);
  }
}

/**
 * Updates an existing DRAFT invoice within the authorized business.
 * Once an invoice is ISSUED, PARTIALLY_PAID, PAID, or CANCELLED, its financial fields are locked.
 */
async function updateDraftInvoice(
  { businessId, invoiceId, body },
  options = {}
) {
  validateHttpInvoiceBodyKeys(body, { isUpdate: true });

  const invoice = await verifyInvoiceOwnership({
    businessId,
    invoiceId,
    session: options.session || null,
  });

  if (invoice.status !== "DRAFT") {
    throw new ServiceError(
      `Only DRAFT invoices can be edited (current status: ${invoice.status}).`,
      "INVOICE_NOT_EDITABLE",
      400
    );
  }

  if (Object.prototype.hasOwnProperty.call(body, "customerId")) {
    await verifyCustomerOwnership({
      businessId,
      customerId: body.customerId,
      session: options.session || null,
      requireActive: true,
    });
    invoice.customerId = body.customerId;
  }

  if (Object.prototype.hasOwnProperty.call(body, "invoiceNumber")) {
    if (
      typeof body.invoiceNumber !== "string" ||
      body.invoiceNumber.trim().length === 0 ||
      body.invoiceNumber.trim().length > 64
    ) {
      throw new ServiceError(
        "Invoice number is required and cannot exceed 64 characters.",
        "INVALID_INVOICE_NUMBER",
        400,
        { field: "invoiceNumber" }
      );
    }
    const nextNumber = body.invoiceNumber.trim().toUpperCase();
    const conflict = await InvoiceModel.findOne({
      businessId,
      invoiceNumber: nextNumber,
      _id: { $ne: invoice._id },
    }).select("_id");
    if (conflict) {
      throw new ServiceError(
        `An invoice with number '${nextNumber}' already exists in your business.`,
        "DUPLICATE_INVOICE_NUMBER",
        409,
        { field: "invoiceNumber" }
      );
    }
    invoice.invoiceNumber = nextNumber;
  }

  const nextIssueDate = Object.prototype.hasOwnProperty.call(body, "issueDate")
    ? parseDateInput(body.issueDate, "issueDate")
    : invoice.issueDate;
  const nextDueDate = Object.prototype.hasOwnProperty.call(body, "dueDate")
    ? parseDateInput(body.dueDate, "dueDate")
    : invoice.dueDate;

  if (nextDueDate.getTime() < nextIssueDate.getTime()) {
    throw new ServiceError(
      "Invoice dueDate cannot be earlier than issueDate.",
      "INVALID_INVOICE_DATES",
      400,
      { field: "dueDate" }
    );
  }
  invoice.issueDate = nextIssueDate;
  invoice.dueDate = nextDueDate;

  if (Object.prototype.hasOwnProperty.call(body, "currency")) {
    const nextCurrency = String(body.currency || "")
      .trim()
      .toUpperCase();
    if (!SUPPORTED_CURRENCIES.includes(nextCurrency)) {
      throw new ServiceError(
        `Currency '${nextCurrency}' is not supported.`,
        "INVALID_CURRENCY",
        400,
        { field: "currency" }
      );
    }
    invoice.currency = nextCurrency;
  }

  if (Object.prototype.hasOwnProperty.call(body, "status")) {
    const nextStatus = String(body.status || "")
      .trim()
      .toUpperCase();
    if (!["DRAFT", "ISSUED"].includes(nextStatus)) {
      throw new ServiceError(
        `Draft invoice status can only be set to DRAFT or ISSUED (received ${nextStatus}).`,
        "INVALID_STATUS_TRANSITION",
        400,
        { field: "status" }
      );
    }
    invoice.status = nextStatus;
  }

  if (Object.prototype.hasOwnProperty.call(body, "notes")) {
    if (body.notes !== null && body.notes !== undefined) {
      if (typeof body.notes !== "string" || body.notes.trim().length > 1000) {
        throw new ServiceError(
          "Notes must be a string not exceeding 1000 characters.",
          "VALIDATION_FAILED",
          400,
          { field: "notes" }
        );
      }
      invoice.notes = body.notes.trim() || undefined;
    } else {
      invoice.notes = undefined;
    }
  }

  const nextLineItems = Object.prototype.hasOwnProperty.call(body, "lineItems")
    ? body.lineItems
    : invoice.lineItems.map((li) => ({
        description: li.description,
        quantity: li.quantity,
        unitPrice: li.unitPrice,
      }));
  const nextDiscount = Object.prototype.hasOwnProperty.call(
    body,
    "discountAmount"
  )
    ? body.discountAmount
    : invoice.discountAmount || 0;
  const nextTax = Object.prototype.hasOwnProperty.call(body, "taxAmount")
    ? body.taxAmount
    : invoice.taxAmount || 0;

  const { totals, normalizedLineItems } = validateAndComputeAuthoritativeTotals({
    lineItems: nextLineItems,
    discountAmount: nextDiscount,
    taxAmount: nextTax,
    clientSubtotal: body.subtotal,
    clientTotalAmount: body.totalAmount,
  });

  invoice.lineItems = normalizedLineItems;
  invoice.subtotal = totals.subtotal;
  invoice.discountAmount = totals.discountAmount;
  invoice.taxAmount = totals.taxAmount;
  invoice.totalAmount = totals.totalAmount;

  try {
    await invoice.validate();
    await invoice.save(
      options.session ? { session: options.session } : undefined
    );
    if (!options.session) {
      await emitBusinessEvent({
        businessId,
        type: "LEDGER_UPDATED",
        payload: { entityType: "Invoice", invoiceId: String(invoice._id) },
      });
    }
    return invoice;
  } catch (err) {
    handleInvoicePersistenceError(err);
  }
}

/**
 * Transitions a DRAFT invoice to ISSUED status within the authorized business.
 */
async function issueInvoice({ businessId, invoiceId }, options = {}) {
  const invoice = await verifyInvoiceOwnership({
    businessId,
    invoiceId,
    session: options.session || null,
  });

  if (invoice.status === "CANCELLED") {
    throw new ServiceError(
      "Cannot issue a cancelled invoice.",
      "INVOICE_CANCELLED",
      400
    );
  }

  if (invoice.status !== "DRAFT") {
    throw new ServiceError(
      `Only DRAFT invoices can be issued (current status: ${invoice.status}).`,
      "INVALID_STATUS_TRANSITION",
      400
    );
  }

  invoice.status = "ISSUED";
  await invoice.save(options.session ? { session: options.session } : undefined);
  if (!options.session) {
    await emitBusinessEvent({
      businessId,
      type: "LEDGER_UPDATED",
      payload: { entityType: "Invoice", invoiceId: String(invoice._id), status: "ISSUED" },
    });
  }
  return invoice;
}

/**
 * Calculates authoritative payment totals for an invoice from persisted PaymentReceipt records.
 * Never relies on a mutable field on the Invoice document.
 */
async function getInvoicePaymentSummary({ businessId, invoiceId }, options = {}) {
  const session = options.session || null;
  const invoice = await verifyInvoiceOwnership({
    businessId,
    invoiceId,
    session,
  });

  const receiptsQuery = PaymentReceiptModel.find({
    businessId,
    invoiceId: invoice._id,
  }).sort({ paymentDate: 1, createdAt: 1 });
  if (session) receiptsQuery.session(session);

  const receipts = await receiptsQuery;

  let amountReceivedPaise = 0;
  for (const r of receipts) {
    amountReceivedPaise += r.amount;
  }

  const outstandingAmountPaise =
    invoice.status === "CANCELLED"
      ? 0
      : Math.max(0, invoice.totalAmount - amountReceivedPaise);

  return {
    invoice,
    receipts,
    totalAmountPaise: invoice.totalAmount,
    amountReceivedPaise,
    outstandingAmountPaise,
    receiptCount: receipts.length,
  };
}

/**
 * Retrieves full invoice details, customer summary, payment receipts history, and derived balances.
 */
async function getInvoiceById({ businessId, invoiceId }, options = {}) {
  const summary = await getInvoicePaymentSummary(
    { businessId, invoiceId },
    options
  );
  const customer = await CustomerModel.findOne({
    _id: summary.invoice.customerId,
    businessId,
  });

  const formattedInvoice = formatInvoiceWithSummary(summary.invoice, {
    amountReceivedPaise: summary.amountReceivedPaise,
    receiptCount: summary.receiptCount,
    customer,
  });

  return {
    invoice: formattedInvoice,
    customer: formattedInvoice.customer || null,
    receipts: summary.receipts,
    totalAmountPaise: summary.totalAmountPaise,
    amountReceivedPaise: summary.amountReceivedPaise,
    outstandingAmountPaise: summary.outstandingAmountPaise,
    receiptCount: summary.receiptCount,
  };
}

/**
 * Lists business-scoped invoices with pagination, filtering (status including OVERDUE,
 * customerId, search, date range), sorting, and authoritative payment/receivable summaries.
 */
async function listInvoices({ businessId, query = {} }) {
  assertValidBusinessId(businessId);

  const page = parseStrictPositiveInt(query.page, 1, "page");
  const limit = parseStrictPositiveInt(query.limit, 10, "limit", 100);
  const skip = (page - 1) * limit;
  const now = new Date();

  const filter = { businessId };

  // Customer filter
  if (query.customerId !== undefined && String(query.customerId).trim() !== "") {
    const cid = String(query.customerId).trim();
    if (!isValidObjectId(cid)) {
      throw new ServiceError(
        "Malformed customerId filter parameter.",
        "INVALID_CUSTOMER_ID",
        400,
        { field: "customerId" }
      );
    }
    filter.customerId = cid;
  }

  // Status filter (supports DRAFT, ISSUED, PARTIALLY_PAID, PAID, CANCELLED, OVERDUE, or ALL)
  if (query.status !== undefined && String(query.status).trim() !== "") {
    const rawStatus = String(query.status).trim().toUpperCase();
    if (rawStatus === "OVERDUE") {
      filter.status = { $in: ["ISSUED", "PARTIALLY_PAID"] };
      filter.dueDate = { $lt: now };
    } else if (rawStatus !== "ALL") {
      if (!INVOICE_STATUSES.includes(rawStatus)) {
        throw new ServiceError(
          `Invalid status filter '${rawStatus}'. Allowed values: ${[
            ...INVOICE_STATUSES,
            "OVERDUE",
            "ALL",
          ].join(", ")}.`,
          "INVALID_STATUS_FILTER",
          400,
          { field: "status" }
        );
      }
      filter.status = rawStatus;
    }
  }

  // Issue date range filter
  if (query.fromDate || query.toDate) {
    filter.issueDate = {};
    if (query.fromDate) {
      filter.issueDate.$gte = parseDateInput(query.fromDate, "fromDate");
    }
    if (query.toDate) {
      filter.issueDate.$lte = parseDateInput(query.toDate, "toDate");
    }
  }

  // Search filter across invoiceNumber and notes
  if (typeof query.search === "string" && query.search.trim().length > 0) {
    const trimmedSearch = query.search.trim();
    if (trimmedSearch.length > 100) {
      throw new ServiceError(
        "Search query cannot exceed 100 characters.",
        "INVALID_SEARCH_QUERY",
        400,
        { field: "search" }
      );
    }
    const safePattern = new RegExp(escapeRegex(trimmedSearch), "i");
    filter.$or = [{ invoiceNumber: safePattern }, { notes: safePattern }];
  }

  // Sort validation
  let sort = { issueDate: -1, createdAt: -1, _id: -1 };
  const hasSortBy =
    query.sortBy !== undefined && String(query.sortBy).trim() !== "";
  const hasSortOrder =
    query.sortOrder !== undefined && String(query.sortOrder).trim() !== "";

  let sortDir = -1;
  if (hasSortOrder) {
    const normalizedOrder = String(query.sortOrder).trim().toLowerCase();
    if (normalizedOrder === "asc") {
      sortDir = 1;
    } else if (normalizedOrder === "desc") {
      sortDir = -1;
    } else {
      throw new ServiceError(
        "Invalid sortOrder parameter. Allowed values are 'asc' or 'desc'.",
        "INVALID_SORT",
        400,
        { field: "sortOrder" }
      );
    }
  }

  if (hasSortBy) {
    const sortField = String(query.sortBy).trim();
    if (!ALLOWED_INVOICE_SORT_FIELDS.has(sortField)) {
      throw new ServiceError(
        `Invalid sortBy field '${sortField}'. Allowed fields: ${Array.from(
          ALLOWED_INVOICE_SORT_FIELDS
        ).join(", ")}.`,
        "INVALID_SORT",
        400,
        { field: "sortBy" }
      );
    }
    sort = { [sortField]: sortDir, _id: -1 };
  } else if (hasSortOrder) {
    sort = { issueDate: sortDir, createdAt: sortDir, _id: -1 };
  }

  const [invoiceDocs, totalItems, allBusinessInvoices, allBusinessReceipts] =
    await Promise.all([
      InvoiceModel.find(filter).sort(sort).skip(skip).limit(limit),
      InvoiceModel.countDocuments(filter),
      InvoiceModel.find({ businessId }).select(
        "_id status totalAmount dueDate"
      ),
      PaymentReceiptModel.find({ businessId }).select("invoiceId amount"),
    ]);

  // Build map of receipt totals across the business
  const receiptTotalsByInvoice = new Map();
  const receiptCountsByInvoice = new Map();
  for (const r of allBusinessReceipts) {
    const key = String(r.invoiceId);
    receiptTotalsByInvoice.set(
      key,
      (receiptTotalsByInvoice.get(key) || 0) + r.amount
    );
    receiptCountsByInvoice.set(key, (receiptCountsByInvoice.get(key) || 0) + 1);
  }

  // Compute business-level receivables KPI summary
  const summary = {
    totalInvoicedPaise: 0,
    totalReceivedPaise: 0,
    totalOutstandingPaise: 0,
    overdueAmountPaise: 0,
    overdueCount: 0,
    draftCount: 0,
    issuedCount: 0,
    partiallyPaidCount: 0,
    paidCount: 0,
    cancelledCount: 0,
  };

  for (const inv of allBusinessInvoices) {
    const key = String(inv._id);
    const received = receiptTotalsByInvoice.get(key) || 0;
    const outstanding =
      inv.status === "CANCELLED"
        ? 0
        : Math.max(0, inv.totalAmount - received);

    if (inv.status === "DRAFT") {
      summary.draftCount += 1;
    } else if (inv.status === "CANCELLED") {
      summary.cancelledCount += 1;
    } else {
      summary.totalInvoicedPaise += inv.totalAmount;
      summary.totalReceivedPaise += received;
      summary.totalOutstandingPaise += outstanding;

      if (inv.status === "ISSUED") summary.issuedCount += 1;
      if (inv.status === "PARTIALLY_PAID") summary.partiallyPaidCount += 1;
      if (inv.status === "PAID") summary.paidCount += 1;

      if (
        (inv.status === "ISSUED" || inv.status === "PARTIALLY_PAID") &&
        outstanding > 0 &&
        inv.dueDate &&
        new Date(inv.dueDate).getTime() < now.getTime()
      ) {
        summary.overdueCount += 1;
        summary.overdueAmountPaise += outstanding;
      }
    }
  }

  // Batch fetch customers for current page
  const customerIds = Array.from(
    new Set(invoiceDocs.map((doc) => String(doc.customerId)))
  );
  const customers =
    customerIds.length > 0
      ? await CustomerModel.find({
          businessId,
          _id: { $in: customerIds },
        })
      : [];
  const customerMap = new Map(customers.map((c) => [String(c._id), c]));

  const invoices = invoiceDocs.map((doc) => {
    const key = String(doc._id);
    return formatInvoiceWithSummary(doc, {
      amountReceivedPaise: receiptTotalsByInvoice.get(key) || 0,
      receiptCount: receiptCountsByInvoice.get(key) || 0,
      customer: customerMap.get(String(doc.customerId)) || null,
      now,
    });
  });

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return {
    invoices,
    items: invoices,
    summary,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

/**
 * Cancels an invoice if and only if no PaymentReceipt records exist against it.
 * Preserves historical payment records and prevents voiding invoices with collected cash.
 * Coordinates with payment recording under an in-process document lock and conditional write.
 */
async function cancelInvoice({ businessId, invoiceId }, options = {}) {
  const lockKey = `invoice:${String(invoiceId)}`;

  return withDocumentLock(lockKey, async () => {
    const summary = await getInvoicePaymentSummary(
      { businessId, invoiceId },
      options
    );
    const { invoice, amountReceivedPaise, receiptCount } = summary;

    if (invoice.status === "CANCELLED") {
      return invoice;
    }

    if (receiptCount > 0 || amountReceivedPaise > 0) {
      throw new ServiceError(
        "Cannot cancel an invoice that already has recorded payment receipts. Historical cash receipts must be preserved.",
        "CANNOT_CANCEL_PAID_OR_PARTIAL_INVOICE",
        400
      );
    }

    // Atomic conditional status update to prevent race conditions with payments
    const updated = await InvoiceModel.findOneAndUpdate(
      {
        _id: invoice._id,
        businessId,
        status: { $in: ["DRAFT", "ISSUED"] },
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
      const latest = await InvoiceModel.findOne({ _id: invoice._id, businessId });
      if (latest && (latest.status === "PARTIALLY_PAID" || latest.status === "PAID")) {
        throw new ServiceError(
          "Cannot cancel an invoice that already has recorded payment receipts. Historical cash receipts must be preserved.",
          "CANNOT_CANCEL_PAID_OR_PARTIAL_INVOICE",
          400
        );
      }
      if (latest && latest.status === "CANCELLED") {
        return latest;
      }
      throw new ServiceError(
        "Invoice could not be cancelled due to a concurrent status update.",
        "CONCURRENT_STATUS_CONFLICT",
        409
      );
    }

    // Safety verification: ensure no receipt slipped in before or during the update
    const receiptsCheck = await PaymentReceiptModel.countDocuments({
      businessId,
      invoiceId: invoice._id,
    });
    if (receiptsCheck > 0) {
      await InvoiceModel.updateOne(
        { _id: invoice._id, businessId },
        { $set: { status: "PARTIALLY_PAID" } }
      );
      throw new ServiceError(
        "Cannot cancel an invoice that already has recorded payment receipts. Historical cash receipts must be preserved.",
        "CANNOT_CANCEL_PAID_OR_PARTIAL_INVOICE",
        400
      );
    }

    if (!options.session) {
      await emitBusinessEvent({
        businessId,
        type: "LEDGER_UPDATED",
        payload: { entityType: "Invoice", invoiceId: String(updated._id), status: "CANCELLED" },
      });
    }

    return updated;
  });
}

/**
 * Records a partial or full PaymentReceipt against an issued invoice inside an atomic
 * transaction and per-document lock.
 *
 * Guarantees:
 * - Verifies invoice belongs to `businessId`.
 * - Rejects payments on CANCELLED or DRAFT invoices.
 * - Computes amount received strictly from persisted PaymentReceipt documents.
 * - Rejects duplicate payment reference numbers on the same invoice.
 * - Supports client idempotency keys with graceful idempotent replay.
 * - Rejects overpayments (`amount > outstandingAmountPaise`).
 * - Transitions invoice status (`ISSUED` -> `PARTIALLY_PAID` -> `PAID`).
 * - Uses optimistic concurrency (`__v`) on the parent Invoice update so simultaneous
 *   transactions cannot both succeed and exceed the outstanding balance.
 * - Fails safely with 503 TRANSACTION_UNSUPPORTED when MongoDB transactions are unavailable.
 */
async function recordInvoicePayment(payload, options = {}) {
  const {
    businessId,
    invoiceId,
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
      "Payment receipt amount must be a strictly positive integer in minor units (paise).",
      "INVALID_PAYMENT_AMOUNT",
      400,
      { field: "amount" }
    );
  }

  const normalizedMethod = String(method || "BANK_TRANSFER")
    .trim()
    .toUpperCase();
  if (!PAYMENT_METHODS.includes(normalizedMethod)) {
    throw new ServiceError(
      `Invalid payment method '${normalizedMethod}'. Allowed methods: ${PAYMENT_METHODS.join(
        ", "
      )}.`,
      "INVALID_PAYMENT_METHOD",
      400,
      { field: "method" }
    );
  }

  let parsedPaymentDate = new Date();
  if (paymentDate !== undefined && paymentDate !== null && paymentDate !== "") {
    parsedPaymentDate =
      paymentDate instanceof Date ? paymentDate : new Date(paymentDate);
    if (!isValidDate(parsedPaymentDate)) {
      throw new ServiceError(
        "Valid paymentDate is required.",
        "INVALID_PAYMENT_DATE",
        400,
        { field: "paymentDate" }
      );
    }
  }

  if (reference !== undefined && reference !== null) {
    if (typeof reference !== "string" || reference.trim().length > 120) {
      throw new ServiceError(
        "Payment reference must be a string not exceeding 120 characters.",
        "VALIDATION_FAILED",
        400,
        { field: "reference" }
      );
    }
  }

  if (idempotencyKey !== undefined && idempotencyKey !== null) {
    if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length > 120) {
      throw new ServiceError(
        "Idempotency key must be a string not exceeding 120 characters.",
        "VALIDATION_FAILED",
        400,
        { field: "idempotencyKey" }
      );
    }
  }

  if (notes !== undefined && notes !== null) {
    if (typeof notes !== "string" || notes.trim().length > 1000) {
      throw new ServiceError(
        "Payment notes must be a string not exceeding 1000 characters.",
        "VALIDATION_FAILED",
        400,
        { field: "notes" }
      );
    }
  }

  const normalizedRef =
    typeof reference === "string" && reference.trim().length > 0
      ? reference.trim()
      : undefined;

  const normalizedIdempotencyKey =
    typeof idempotencyKey === "string" && idempotencyKey.trim().length > 0
      ? idempotencyKey.trim()
      : undefined;

  const lockKey = `invoice:${String(invoiceId)}`;

  return withDocumentLock(lockKey, async () => {
    const paymentResult = await executeInTransaction(async (session, txContext) => {
      // 1. Verify invoice belongs to authorized business inside transaction
      const invoice = await verifyInvoiceOwnership({
        businessId,
        invoiceId,
        session,
      });

      // 2. Enforce status lifecycle restrictions
      if (invoice.status === "CANCELLED") {
        throw new ServiceError(
          "Cannot record a payment receipt against a CANCELLED invoice.",
          "INVOICE_CANCELLED",
          400
        );
      }

      if (invoice.status === "DRAFT") {
        throw new ServiceError(
          "Cannot record a payment receipt against a DRAFT invoice. Issue the invoice first.",
          "INVOICE_NOT_ISSUED",
          400
        );
      }

      // Check for existing idempotent submission
      if (normalizedIdempotencyKey) {
        const existingByIdempotency = await PaymentReceiptModel.findOne({
          businessId,
          idempotencyKey: normalizedIdempotencyKey,
        });
        if (existingByIdempotency) {
          if (String(existingByIdempotency.invoiceId) === String(invoice._id)) {
            const summary = await getInvoicePaymentSummary({
              businessId,
              invoiceId: invoice._id,
            });
            return {
              receipt: existingByIdempotency,
              invoice: formatInvoiceWithSummary(summary.invoice, {
                amountReceivedPaise: summary.amountReceivedPaise,
                receiptCount: summary.receiptCount,
              }),
              amountReceivedPaise: summary.amountReceivedPaise,
              outstandingAmountPaise: summary.outstandingAmountPaise,
              isIdempotentReplay: true,
            };
          } else {
            throw new ServiceError(
              "Idempotency key has already been used for another transaction.",
              "IDEMPOTENCY_KEY_REUSE_FORBIDDEN",
              409,
              { field: "idempotencyKey" }
            );
          }
        }
      }

      // 3. Calculate persisted receipts total inside the transaction
      const receiptsQuery = PaymentReceiptModel.find({
        businessId,
        invoiceId: invoice._id,
      });
      if (session) receiptsQuery.session(session);
      const existingReceipts = await receiptsQuery;

      // Prevent duplicate payment processing when a reference number is provided
      if (normalizedRef) {
        const duplicateReceipt = existingReceipts.find(
          (r) =>
            typeof r.reference === "string" &&
            r.reference.trim().toLowerCase() === normalizedRef.toLowerCase()
        );
        if (duplicateReceipt) {
          throw new ServiceError(
            `A payment receipt with reference '${normalizedRef}' has already been recorded for this invoice.`,
            "DUPLICATE_PAYMENT_REFERENCE",
            409,
            { field: "reference" }
          );
        }
      }

      let paidSoFarPaise = 0;
      for (const r of existingReceipts) {
        paidSoFarPaise += r.amount;
      }

      const outstandingPaise = invoice.totalAmount - paidSoFarPaise;

      if (outstandingPaise <= 0 || invoice.status === "PAID") {
        throw new ServiceError(
          "Invoice is already fully paid. No further receipts can be recorded.",
          "INVOICE_ALREADY_PAID",
          400
        );
      }

      if (amount > outstandingPaise) {
        throw new ServiceError(
          `Overpayment rejected: payment amount (${amount} paise) exceeds remaining invoice outstanding balance (${outstandingPaise} paise).`,
          "OVERPAYMENT_REJECTED",
          400,
          {
            attemptedAmountPaise: amount,
            outstandingAmountPaise: outstandingPaise,
            invoiceTotalPaise: invoice.totalAmount,
            alreadyReceivedPaise: paidSoFarPaise,
          }
        );
      }

      // 4. Persist new PaymentReceipt
      const receipt = new PaymentReceiptModel({
        businessId,
        invoiceId: invoice._id,
        amount,
        paymentDate: parsedPaymentDate,
        method: normalizedMethod,
        reference: normalizedRef,
        idempotencyKey: normalizedIdempotencyKey,
        notes:
          typeof notes === "string" && notes.trim().length > 0
            ? notes.trim()
            : undefined,
      });

      try {
        await receipt.validate();
        await receipt.save(session ? { session } : undefined);
      } catch (saveErr) {
        if (saveErr && saveErr.code === 11000) {
          if (
            normalizedIdempotencyKey &&
            (saveErr.message.includes("idempotencyKey") ||
              (saveErr.keyPattern && saveErr.keyPattern.idempotencyKey))
          ) {
            const existing = await PaymentReceiptModel.findOne({
              businessId,
              idempotencyKey: normalizedIdempotencyKey,
            });
            if (existing && String(existing.invoiceId) === String(invoice._id)) {
              const summary = await getInvoicePaymentSummary({
                businessId,
                invoiceId: invoice._id,
              });
              return {
                receipt: existing,
                invoice: formatInvoiceWithSummary(summary.invoice, {
                  amountReceivedPaise: summary.amountReceivedPaise,
                  receiptCount: summary.receiptCount,
                }),
                amountReceivedPaise: summary.amountReceivedPaise,
                outstandingAmountPaise: summary.outstandingAmountPaise,
                isIdempotentReplay: true,
              };
            }
          }
          if (
            normalizedRef &&
            (saveErr.message.includes("reference") ||
              (saveErr.keyPattern && saveErr.keyPattern.reference))
          ) {
            throw new ServiceError(
              `A payment receipt with reference '${normalizedRef}' has already been recorded for this invoice.`,
              "DUPLICATE_PAYMENT_REFERENCE",
              409,
              { field: "reference" }
            );
          }
        }
        throw saveErr;
      }

      // Register compensation for controlled unit-of-work test adapters
      txContext.registerCompensation(async () => {
        await PaymentReceiptModel.deleteOne({ _id: receipt._id });
      });

      // Optional failure injection hook for deterministic transaction rollback testing
      if (typeof options.beforeParentUpdateHook === "function") {
        await options.beforeParentUpdateHook({ invoice, receipt, session });
      }

      // 5. Compute updated status
      const newPaidTotalPaise = paidSoFarPaise + amount;
      const newOutstandingPaise = invoice.totalAmount - newPaidTotalPaise;
      const nextStatus = newOutstandingPaise === 0 ? "PAID" : "PARTIALLY_PAID";

      // 6. Atomic optimistic concurrency update (__v check) on parent Invoice
      const updateQuery = InvoiceModel.findOneAndUpdate(
        {
          _id: invoice._id,
          businessId,
          __v: invoice.__v,
          status: { $in: ["ISSUED", "PARTIALLY_PAID"] },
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

      const updatedInvoice = await updateQuery;
      if (!updatedInvoice) {
        throw new ServiceError(
          "Concurrent invoice modification detected. Payment aborted to prevent balance inconsistency.",
          "CONCURRENT_PAYMENT_CONFLICT",
          409
        );
      }

      return {
        receipt,
        invoice: updatedInvoice,
        amountReceivedPaise: newPaidTotalPaise,
        outstandingAmountPaise: newOutstandingPaise,
      };
    }, options);
    if (!options.session && paymentResult && !paymentResult.isIdempotentReplay) {
      await emitBusinessEvent({
        businessId,
        type: "PAYMENT_RECEIVED",
        payload: {
          entityType: "PaymentReceipt",
          invoiceId: String(invoiceId),
          amountPaise: amount,
        },
      });
    }
    return paymentResult;
  });
}

module.exports = {
  WRITABLE_INVOICE_FIELDS,
  IMMUTABLE_INVOICE_FIELDS,
  ALLOWED_INVOICE_SORT_FIELDS,
  validateHttpInvoiceBodyKeys,
  validateHttpPaymentBodyKeys,
  formatInvoiceWithSummary,
  createInvoice,
  updateDraftInvoice,
  issueInvoice,
  cancelInvoice,
  getInvoicePaymentSummary,
  getInvoiceById,
  listInvoices,
  recordInvoicePayment,
};
