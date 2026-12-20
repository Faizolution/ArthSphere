const nodemailer = require("nodemailer");
const { RecurringRuleModel, RULE_TYPES, RULE_FREQUENCIES } = require("../model/RecurringRuleModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { CustomerModel } = require("../model/CustomerModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { createInvoice } = require("./invoiceService");
const { getLedgerSummary } = require("./ledgerSummaryService");
const { verifyCustomerOwnership, assertValidBusinessId } = require("./businessIntegrityService");
const { isPositiveMinorUnits, isValidObjectId, paiseToRupees } = require("../utils/monetary");
const { assertAllowedBodyKeys, parseDateInput } = require("../utils/queryHelpers");
const { ServiceError } = require("../utils/ServiceError");

const WRITABLE_RULE_FIELDS = new Set([
  "ruleType",
  "title",
  "frequency",
  "nextRunDate",
  "isActive",
  "category",
  "amount",
  "customerId",
  "lineItems",
  "taxAmount",
  "notes",
]);

function advanceNextRunDate(currentDate, frequency) {
  const next = new Date(currentDate);
  if (frequency === "WEEKLY") {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (frequency === "QUARTERLY") {
    next.setUTCMonth(next.getUTCMonth() + 3);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next;
}

function createEmailTransport() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  // Safe zero-network fallback transport for local dev/testing
  return nodemailer.createTransport({ jsonTransport: true });
}

async function listRecurringRules({ businessId }) {
  assertValidBusinessId(businessId);
  const items = await RecurringRuleModel.find({ businessId })
    .sort({ nextRunDate: 1, createdAt: -1 })
    .lean();
  return { items };
}

async function createRecurringRule({ businessId, body }) {
  assertValidBusinessId(businessId);
  assertAllowedBodyKeys(body, WRITABLE_RULE_FIELDS);

  const ruleType = String(body.ruleType || "OPERATING_EXPENSE")
    .trim()
    .toUpperCase();
  if (!RULE_TYPES.includes(ruleType)) {
    throw new ServiceError(
      `Invalid ruleType '${ruleType}'.`,
      "INVALID_RULE_TYPE",
      400,
      { field: "ruleType" }
    );
  }

  const frequency = String(body.frequency || "MONTHLY")
    .trim()
    .toUpperCase();
  if (!RULE_FREQUENCIES.includes(frequency)) {
    throw new ServiceError(
      `Invalid frequency '${frequency}'.`,
      "INVALID_FREQUENCY",
      400,
      { field: "frequency" }
    );
  }

  const nextRunDate = parseDateInput(body.nextRunDate, "nextRunDate");

  if (ruleType === "OPERATING_EXPENSE") {
    if (!isPositiveMinorUnits(body.amount)) {
      throw new ServiceError(
        "Recurring operating expense requires a positive integer amount in paise.",
        "INVALID_RULE_AMOUNT",
        400,
        { field: "amount" }
      );
    }
  } else if (ruleType === "DRAFT_INVOICE") {
    await verifyCustomerOwnership({
      businessId,
      customerId: body.customerId,
      requireActive: true,
    });
    if (!Array.isArray(body.lineItems) || body.lineItems.length === 0) {
      throw new ServiceError(
        "Recurring invoice rule requires at least one line item.",
        "EMPTY_LINE_ITEMS",
        400
      );
    }
  }

  const rule = new RecurringRuleModel({
    businessId,
    ruleType,
    title: body.title,
    frequency,
    nextRunDate,
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    category: body.category,
    amount: body.amount,
    customerId: body.customerId,
    lineItems: body.lineItems,
    taxAmount: body.taxAmount || 0,
    notes: body.notes,
  });

  await rule.validate();
  await rule.save();
  return rule.toObject();
}

async function toggleRecurringRule({ businessId, ruleId, isActive }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(ruleId)) {
    throw new ServiceError("Malformed rule ID.", "INVALID_RULE_ID", 400);
  }

  const updated = await RecurringRuleModel.findOneAndUpdate(
    { _id: ruleId, businessId },
    { $set: { isActive: Boolean(isActive) } },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw new ServiceError("Recurring rule not found.", "RULE_NOT_FOUND", 404);
  }
  return updated;
}

async function deleteRecurringRule({ businessId, ruleId }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(ruleId)) {
    throw new ServiceError("Malformed rule ID.", "INVALID_RULE_ID", 400);
  }

  const deleted = await RecurringRuleModel.findOneAndDelete({
    _id: ruleId,
    businessId,
  }).lean();

  if (!deleted) {
    throw new ServiceError("Recurring rule not found.", "RULE_NOT_FOUND", 404);
  }
  return { deletedId: String(ruleId) };
}

/**
 * Executes due active recurring rules up to `asOfDate` and advances `nextRunDate` atomically.
 */
async function processDueRecurringRules({ businessId = null, asOfDate = new Date() } = {}) {
  const filter = {
    isActive: true,
    nextRunDate: { $lte: asOfDate },
  };
  if (businessId) filter.businessId = businessId;

  const dueRules = await RecurringRuleModel.find(filter);
  const generated = [];

  for (const rule of dueRules) {
    const claimedNextDate = advanceNextRunDate(rule.nextRunDate, rule.frequency);
    const claimed = await RecurringRuleModel.findOneAndUpdate(
      {
        _id: rule._id,
        isActive: true,
        nextRunDate: rule.nextRunDate,
      },
      {
        $set: {
          nextRunDate: claimedNextDate,
          lastRunAt: asOfDate,
        },
      },
      { returnDocument: "after" }
    );
    if (!claimed) continue;

    if (rule.ruleType === "OPERATING_EXPENSE") {
      const due = new Date(rule.nextRunDate.getTime() + 5 * 86400000);
      const expense = await OperatingExpenseModel.create({
        businessId: rule.businessId,
        description: rule.title,
        category: rule.category || "MISCELLANEOUS",
        amount: rule.amount,
        expenseDate: rule.nextRunDate,
        dueDate: due,
        status: "UNPAID",
        notes: rule.notes || "Auto-generated from recurring rule",
      });
      generated.push({
        ruleId: String(rule._id),
        ruleType: rule.ruleType,
        createdEntityId: String(expense._id),
      });
    } else if (rule.ruleType === "DRAFT_INVOICE") {
      const due = new Date(rule.nextRunDate.getTime() + 14 * 86400000);
      const stamp = rule.nextRunDate.toISOString().slice(0, 10).replace(/-/g, "");
      const suffix = String(rule._id).slice(-4).toUpperCase();
      const invoice = await createInvoice({
        businessId: rule.businessId,
        customerId: rule.customerId,
        invoiceNumber: `REC-${stamp}-${suffix}`,
        issueDate: rule.nextRunDate,
        dueDate: due,
        lineItems: rule.lineItems,
        taxAmount: rule.taxAmount || 0,
        status: "DRAFT",
        notes: rule.notes || "Auto-generated from recurring rule",
      });
      generated.push({
        ruleId: String(rule._id),
        ruleType: rule.ruleType,
        createdEntityId: String(invoice._id),
      });
    }
  }

  return {
    processedCount: generated.length,
    generated,
  };
}

/**
 * Finds overdue and upcoming (T-3 days) invoices plus safety-threshold cash alerts,
 * and dispatches notifications via configured SMTP (or JSON dry-run transport).
 */
async function sendOverdueAndUpcomingReminders({
  businessId,
  asOfDate = new Date(),
  recipientOverrideEmail = null,
}) {
  assertValidBusinessId(businessId);
  const windowEnd = new Date(asOfDate.getTime() + 3 * 86400000);

  const [candidateInvoices, ledger] = await Promise.all([
    InvoiceModel.find({
      businessId,
      status: { $in: ["ISSUED", "PARTIALLY_PAID"] },
      dueDate: { $lte: windowEnd },
    }).lean(),
    getLedgerSummary({ businessId, now: asOfDate }),
  ]);

  const invoiceIds = candidateInvoices.map((i) => i._id);
  const customerIds = Array.from(
    new Set(candidateInvoices.map((i) => String(i.customerId)))
  );

  const [receiptAgg, customers] = await Promise.all([
    invoiceIds.length > 0
      ? PaymentReceiptModel.aggregate([
          { $match: { businessId: ledger.cashPosition ? candidateInvoices[0].businessId : businessId, invoiceId: { $in: invoiceIds } } },
          { $group: { _id: "$invoiceId", paid: { $sum: "$amount" } } },
        ])
      : [],
    customerIds.length > 0
      ? CustomerModel.find({ businessId, _id: { $in: customerIds } }).lean()
      : [],
  ]);

  const paidMap = new Map(receiptAgg.map((r) => [String(r._id), r.paid]));
  const custMap = new Map(customers.map((c) => [String(c._id), c]));

  const transport = createEmailTransport();
  const fromEmail = process.env.SMTP_FROM || "noreply@arthsphere.local";
  const dispatches = [];

  for (const inv of candidateInvoices) {
    const customer = custMap.get(String(inv.customerId));
    const toEmail = customer?.email || recipientOverrideEmail;
    if (!toEmail) continue;

    const received = paidMap.get(String(inv._id)) || 0;
    const outstanding = Math.max(0, inv.totalAmount - received);
    if (outstanding <= 0) continue;

    const isOverdue = new Date(inv.dueDate).getTime() < asOfDate.getTime();
    const subject = isOverdue
      ? `Payment Overdue: Invoice ${inv.invoiceNumber}`
      : `Payment Reminder: Invoice ${inv.invoiceNumber} due soon`;

    await transport.sendMail({
      from: fromEmail,
      to: toEmail,
      subject,
      text: `Dear ${customer?.name || "Customer"},\n\nInvoice ${
        inv.invoiceNumber
      } has an outstanding balance of ${ledger.currency} ${paiseToRupees(
        outstanding
      ).toFixed(2)} (Due: ${new Date(inv.dueDate).toISOString().slice(0, 10)}).\n\nThank you.`,
    });

    dispatches.push({
      invoiceId: String(inv._id),
      invoiceNumber: inv.invoiceNumber,
      to: toEmail,
      type: isOverdue ? "OVERDUE" : "UPCOMING",
      outstandingPaise: outstanding,
    });
  }

  return {
    remindersSent: dispatches.length,
    dispatches,
    cashAlertTriggered: ledger.cashPosition.isBelowSafetyThreshold,
    currentCashBalancePaise: ledger.cashPosition.currentCashBalancePaise,
    safetyThresholdPaise: ledger.cashPosition.safetyThresholdPaise,
    smtpConfigured: Boolean(process.env.SMTP_HOST),
  };
}

module.exports = {
  listRecurringRules,
  createRecurringRule,
  toggleRecurringRule,
  deleteRecurringRule,
  processDueRecurringRules,
  sendOverdueAndUpcomingReminders,
};
