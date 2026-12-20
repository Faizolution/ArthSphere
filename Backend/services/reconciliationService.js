const crypto = require("crypto");
const mongoose = require("mongoose");
const { parse } = require("csv-parse/sync");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { recordInvoicePayment } = require("./invoiceService");
const { recordSupplierBillPayment } = require("./supplierBillService");
const { payOperatingExpense } = require("./operatingExpenseService");
const { assertValidBusinessId } = require("./businessIntegrityService");
const { rupeesToPaise, isPositiveMinorUnits } = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function pickField(record, candidates) {
  for (const key of Object.keys(record)) {
    const normalized = key.trim().toLowerCase().replace(/[\s_-]+/g, "");
    if (candidates.includes(normalized)) {
      return record[key];
    }
  }
  return undefined;
}

/**
 * Parses a CSV bank statement string/buffer into normalized transaction rows in integer paise.
 */
function parseBankCsv(input) {
  let rows;
  try {
    rows = parse(input, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
  } catch (err) {
    throw new ServiceError(
      `Malformed CSV bank statement: ${err.message}`,
      "INVALID_CSV",
      400
    );
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new ServiceError(
      "Bank statement CSV contains no transaction rows.",
      "EMPTY_CSV",
      400
    );
  }

  return rows.map((raw, idx) => {
    const dateVal = pickField(raw, ["date", "txndate", "valuedate", "transactiondate"]);
    const description =
      pickField(raw, ["description", "narration", "particulars", "memo"]) || "";
    const reference =
      pickField(raw, ["reference", "ref", "utr", "chequeno", "refno"]) || "";
    const creditVal = pickField(raw, ["credit", "deposit", "cr"]);
    const debitVal = pickField(raw, ["debit", "withdrawal", "dr"]);
    const amountVal = pickField(raw, ["amount", "value"]);
    const typeVal = pickField(raw, ["type", "drcr"]);

    let direction = "CREDIT";
    let amountPaise = 0;

    if (creditVal && Number(String(creditVal).replace(/,/g, "")) > 0) {
      direction = "CREDIT";
      amountPaise = rupeesToPaise(Number(String(creditVal).replace(/,/g, "")));
    } else if (debitVal && Number(String(debitVal).replace(/,/g, "")) > 0) {
      direction = "DEBIT";
      amountPaise = rupeesToPaise(Number(String(debitVal).replace(/,/g, "")));
    } else if (amountVal !== undefined && amountVal !== "") {
      const num = Number(String(amountVal).replace(/,/g, ""));
      if (!Number.isFinite(num) || num === 0) {
        throw new ServiceError(
          `Row ${idx + 1}: invalid transaction amount '${amountVal}'.`,
          "INVALID_CSV_ROW",
          400
        );
      }
      if (typeVal && String(typeVal).trim().toUpperCase().startsWith("D")) {
        direction = "DEBIT";
        amountPaise = rupeesToPaise(Math.abs(num));
      } else if (num < 0) {
        direction = "DEBIT";
        amountPaise = rupeesToPaise(Math.abs(num));
      } else {
        direction = "CREDIT";
        amountPaise = rupeesToPaise(num);
      }
    } else {
      throw new ServiceError(
        `Row ${idx + 1}: missing amount, credit, or debit value.`,
        "INVALID_CSV_ROW",
        400
      );
    }

    const parsedDate = dateVal ? new Date(dateVal) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      throw new ServiceError(
        `Row ${idx + 1}: invalid date '${dateVal}'.`,
        "INVALID_CSV_ROW",
        400
      );
    }

    return {
      rowIndex: idx,
      date: parsedDate.toISOString(),
      description: String(description).trim(),
      reference: String(reference).trim(),
      direction,
      amountPaise,
    };
  });
}

function scoreCandidate({ row, targetAmountPaise, docNumber, docDate }) {
  let score = 0;
  const reasons = [];

  const diff = Math.abs(row.amountPaise - targetAmountPaise);
  if (diff === 0) {
    score += 60;
    reasons.push("Exact amount match");
  } else if (diff <= 100) {
    score += 35;
    reasons.push("Near amount match");
  } else if (row.amountPaise < targetAmountPaise && row.amountPaise > 0) {
    score += 15;
    reasons.push("Possible partial settlement");
  }

  const haystack = `${row.description} ${row.reference}`.toUpperCase();
  if (docNumber && haystack.includes(String(docNumber).toUpperCase())) {
    score += 30;
    reasons.push(`Reference matches ${docNumber}`);
  }

  if (docDate) {
    const daysApart =
      Math.abs(new Date(row.date).getTime() - new Date(docDate).getTime()) /
      MS_PER_DAY;
    if (daysApart <= 7) {
      score += 10;
      reasons.push("Date within 7 days");
    }
  }

  return { score, reasons };
}

/**
 * Matches parsed bank CSV rows against open AR/AP/Expense obligations and returns ranked proposals.
 */
async function previewBankReconciliation({ businessId, csvText, rows: inputRows }) {
  assertValidBusinessId(businessId);
  const bizObjId = new mongoose.Types.ObjectId(String(businessId));

  const parsedRows = Array.isArray(inputRows)
    ? inputRows.map((r, idx) => ({
        rowIndex: r.rowIndex ?? idx,
        date: new Date(r.date || Date.now()).toISOString(),
        description: String(r.description || "").trim(),
        reference: String(r.reference || "").trim(),
        direction: String(r.direction || "CREDIT").toUpperCase(),
        amountPaise: Number(r.amountPaise),
      }))
    : parseBankCsv(csvText);

  const batchId = crypto
    .createHash("sha256")
    .update(csvText ? String(csvText) : JSON.stringify(parsedRows))
    .digest("hex")
    .slice(0, 16);

  const [openInvoices, receiptAgg, openBills, billPayAgg, unpaidExpenses] =
    await Promise.all([
      InvoiceModel.find({
        businessId: bizObjId,
        status: { $in: ["ISSUED", "PARTIALLY_PAID"] },
      }).lean(),
      PaymentReceiptModel.aggregate([
        { $match: { businessId: bizObjId } },
        { $group: { _id: "$invoiceId", settled: { $sum: "$amount" } } },
      ]),
      SupplierBillModel.find({
        businessId: bizObjId,
        status: { $in: ["RECEIVED", "PARTIALLY_PAID"] },
      }).lean(),
      SupplierBillPaymentModel.aggregate([
        { $match: { businessId: bizObjId } },
        { $group: { _id: "$supplierBillId", settled: { $sum: "$amount" } } },
      ]),
      OperatingExpenseModel.find({
        businessId: bizObjId,
        status: "UNPAID",
      }).lean(),
    ]);

  const invPaidMap = new Map(receiptAgg.map((r) => [String(r._id), r.settled]));
  const billPaidMap = new Map(billPayAgg.map((r) => [String(r._id), r.settled]));

  const creditPool = openInvoices
    .map((inv) => ({
      entityType: "Invoice",
      entityId: String(inv._id),
      label: inv.invoiceNumber,
      outstandingPaise: Math.max(
        0,
        inv.totalAmount - (invPaidMap.get(String(inv._id)) || 0)
      ),
      dueDate: inv.dueDate,
    }))
    .filter((x) => x.outstandingPaise > 0);

  const debitPool = [
    ...openBills
      .map((bill) => ({
        entityType: "SupplierBill",
        entityId: String(bill._id),
        label: bill.billNumber || "Unnumbered Bill",
        outstandingPaise: Math.max(
          0,
          bill.totalAmount - (billPaidMap.get(String(bill._id)) || 0)
        ),
        dueDate: bill.dueDate,
      }))
      .filter((x) => x.outstandingPaise > 0),
    ...unpaidExpenses.map((exp) => ({
      entityType: "OperatingExpense",
      entityId: String(exp._id),
      label: exp.description,
      outstandingPaise: exp.amount,
      dueDate: exp.dueDate || exp.expenseDate,
    })),
  ];

  const proposals = parsedRows.map((row) => {
    const pool = row.direction === "CREDIT" ? creditPool : debitPool;
    const scored = pool
      .map((cand) => {
        const { score, reasons } = scoreCandidate({
          row,
          targetAmountPaise: cand.outstandingPaise,
          docNumber: cand.label,
          docDate: cand.dueDate,
        });
        return {
          ...cand,
          score,
          reasons,
        };
      })
      .filter((c) => c.score >= 30)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    return {
      ...row,
      suggestedMatch: scored[0] || null,
      candidates: scored,
    };
  });

  return {
    batchId,
    rowCount: proposals.length,
    matchedCount: proposals.filter((p) => Boolean(p.suggestedMatch)).length,
    proposals,
  };
}

/**
 * Commits user-approved bank statement matches idempotently into PaymentReceipt,
 * SupplierBillPayment, or paid OperatingExpense records.
 */
async function commitBankReconciliation({
  businessId,
  batchId,
  matches,
  invoiceTxOptions = {},
  billTxOptions = {},
}) {
  assertValidBusinessId(businessId);
  if (!batchId || !Array.isArray(matches) || matches.length === 0) {
    throw new ServiceError(
      "batchId and at least one approved match are required.",
      "INVALID_RECONCILIATION_COMMIT",
      400
    );
  }

  const committed = [];
  let replayedCount = 0;

  for (const m of matches) {
    if (!isPositiveMinorUnits(m.amountPaise)) {
      throw new ServiceError(
        "Match amountPaise must be a positive integer.",
        "INVALID_MATCH_AMOUNT",
        400
      );
    }
    const idempotencyKey = `bankcsv:${batchId}:${m.rowIndex}`;
    const paymentDate = m.date ? new Date(m.date) : new Date();
    const reference = m.reference || idempotencyKey;

    if (m.entityType === "Invoice") {
      const res = await recordInvoicePayment(
        {
          businessId,
          invoiceId: m.entityId,
          amount: m.amountPaise,
          paymentDate,
          method: "BANK_TRANSFER",
          reference,
          idempotencyKey,
          notes: `Reconciled from bank CSV batch ${batchId}`,
        },
        invoiceTxOptions
      );
      if (res.isIdempotentReplay) replayedCount += 1;
      else committed.push({ rowIndex: m.rowIndex, entityType: "Invoice", entityId: m.entityId });
    } else if (m.entityType === "SupplierBill") {
      const res = await recordSupplierBillPayment(
        {
          businessId,
          supplierBillId: m.entityId,
          amount: m.amountPaise,
          paymentDate,
          method: "BANK_TRANSFER",
          reference,
          idempotencyKey,
          notes: `Reconciled from bank CSV batch ${batchId}`,
        },
        billTxOptions
      );
      if (res.isIdempotentReplay) replayedCount += 1;
      else committed.push({ rowIndex: m.rowIndex, entityType: "SupplierBill", entityId: m.entityId });
    } else if (m.entityType === "OperatingExpense") {
      const exp = await payOperatingExpense({
        businessId,
        expenseId: m.entityId,
        body: {
          paymentDate,
          paymentMethod: "BANK_TRANSFER",
          reference,
        },
      });
      committed.push({
        rowIndex: m.rowIndex,
        entityType: "OperatingExpense",
        entityId: String(exp._id),
      });
    } else {
      throw new ServiceError(
        `Unsupported match entityType '${m.entityType}'.`,
        "INVALID_MATCH_ENTITY",
        400
      );
    }
  }

  return {
    batchId,
    committedCount: committed.length,
    replayedCount,
    committed,
  };
}

module.exports = {
  parseBankCsv,
  previewBankReconciliation,
  commitBankReconciliation,
};
