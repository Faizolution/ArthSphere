const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const { BusinessModel } = require("../model/BusinessModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const { getLedgerSummary } = require("./ledgerSummaryService");
const { assertValidBusinessId } = require("./businessIntegrityService");
const { paiseToRupees } = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");

const VALID_REPORT_TYPES = ["pnl", "cashflow", "gst", "aging"];
const VALID_EXPORT_FORMATS = ["csv", "xlsx", "pdf"];

function resolveDateWindow({ from, to } = {}) {
  const now = new Date();
  let start;
  let end;

  if (from) {
    start = new Date(from);
    if (Number.isNaN(start.getTime())) {
      throw new ServiceError(
        "Invalid 'from' date parameter.",
        "INVALID_DATE_RANGE",
        400
      );
    }
  } else {
    start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  }

  if (to) {
    end = new Date(to);
    if (Number.isNaN(end.getTime())) {
      throw new ServiceError(
        "Invalid 'to' date parameter.",
        "INVALID_DATE_RANGE",
        400
      );
    }
  } else {
    end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
    );
  }

  // Expand date-only 'to' string (YYYY-MM-DD) to end of UTC day
  if (typeof to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(to.trim())) {
    end.setUTCHours(23, 59, 59, 999);
  }

  if (start.getTime() > end.getTime()) {
    throw new ServiceError(
      "'from' date cannot be later than 'to' date.",
      "INVALID_DATE_RANGE",
      400
    );
  }

  return { start, end };
}

function monthKey(dt) {
  return new Date(dt).toISOString().slice(0, 7);
}

function escapeCsvCell(val) {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an accrual Profit & Loss statement in exact integer paise with monthly buckets.
 */
async function getProfitAndLossReport({ businessId, from, to } = {}) {
  assertValidBusinessId(businessId);
  const { start, end } = resolveDateWindow({ from, to });

  const [business, invoices, bills, expenses] = await Promise.all([
    BusinessModel.findById(businessId).select("name currency gstin").lean(),
    InvoiceModel.find({
      businessId,
      status: { $in: ["ISSUED", "PARTIALLY_PAID", "PAID"] },
      issueDate: { $gte: start, $lte: end },
    })
      .select("invoiceNumber issueDate subtotal discountAmount taxAmount totalAmount")
      .lean(),
    SupplierBillModel.find({
      businessId,
      status: { $in: ["RECEIVED", "PARTIALLY_PAID", "PAID"] },
      issueDate: { $gte: start, $lte: end },
    })
      .select("billNumber issueDate subtotal taxAmount totalAmount")
      .lean(),
    OperatingExpenseModel.find({
      businessId,
      status: { $ne: "CANCELLED" },
      expenseDate: { $gte: start, $lte: end },
    })
      .select("description category amount expenseDate status")
      .lean(),
  ]);

  let billedRevenueNetPaise = 0;
  let outputGstPaise = 0;
  let grossBilledRevenuePaise = 0;
  const monthlyMap = new Map();

  const ensureMonth = (m) => {
    if (!monthlyMap.has(m)) {
      monthlyMap.set(m, {
        month: m,
        revenuePaise: 0,
        supplierCostPaise: 0,
        operatingExpensePaise: 0,
        netProfitPaise: 0,
      });
    }
    return monthlyMap.get(m);
  };

  for (const inv of invoices) {
    const net = (inv.subtotal || 0) - (inv.discountAmount || 0);
    billedRevenueNetPaise += net;
    outputGstPaise += inv.taxAmount || 0;
    grossBilledRevenuePaise += inv.totalAmount || 0;
    ensureMonth(monthKey(inv.issueDate)).revenuePaise += net;
  }

  let supplierCostNetPaise = 0;
  let inputTaxCreditPaise = 0;
  let grossSupplierCostPaise = 0;
  for (const bill of bills) {
    const net = bill.subtotal || 0;
    supplierCostNetPaise += net;
    inputTaxCreditPaise += bill.taxAmount || 0;
    grossSupplierCostPaise += bill.totalAmount || 0;
    ensureMonth(monthKey(bill.issueDate)).supplierCostPaise += net;
  }

  let operatingExpensesPaise = 0;
  const categoryTotals = new Map();
  for (const exp of expenses) {
    const amt = exp.amount || 0;
    operatingExpensesPaise += amt;
    const cat = exp.category || "MISCELLANEOUS";
    categoryTotals.set(cat, (categoryTotals.get(cat) || 0) + amt);
    ensureMonth(monthKey(exp.expenseDate)).operatingExpensePaise += amt;
  }

  const grossProfitPaise = billedRevenueNetPaise - supplierCostNetPaise;
  const netOperatingProfitPaise = grossProfitPaise - operatingExpensesPaise;
  const profitMarginPct =
    billedRevenueNetPaise > 0
      ? Math.round((netOperatingProfitPaise / billedRevenueNetPaise) * 1000) / 10
      : 0;

  const monthlyBreakdown = Array.from(monthlyMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      netProfitPaise:
        m.revenuePaise - m.supplierCostPaise - m.operatingExpensePaise,
    }));

  const operatingExpensesByCategory = Array.from(categoryTotals.entries())
    .map(([category, totalPaise]) => ({ category, totalPaise }))
    .sort((a, b) => b.totalPaise - a.totalPaise);

  return {
    businessName: business?.name || "ArthSphere Business",
    currency: business?.currency || "INR",
    period: {
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    },
    counts: {
      invoices: invoices.length,
      supplierBills: bills.length,
      operatingExpenses: expenses.length,
    },
    billedRevenueNetPaise,
    outputGstPaise,
    grossBilledRevenuePaise,
    supplierCostNetPaise,
    inputTaxCreditPaise,
    grossSupplierCostPaise,
    grossProfitPaise,
    operatingExpensesPaise,
    netOperatingProfitPaise,
    profitMarginPct,
    operatingExpensesByCategory,
    monthlyBreakdown,
  };
}

/**
 * Generates a Direct Cash-Flow statement from settled receipts, bill payments, and paid expenses.
 */
async function getDirectCashFlowReport({ businessId, from, to } = {}) {
  assertValidBusinessId(businessId);
  const { start, end } = resolveDateWindow({ from, to });

  const [business, receipts, billPayments, paidExpenses] = await Promise.all([
    BusinessModel.findById(businessId).select("name currency").lean(),
    PaymentReceiptModel.find({
      businessId,
      paymentDate: { $gte: start, $lte: end },
    })
      .select("amount paymentDate method reference")
      .lean(),
    SupplierBillPaymentModel.find({
      businessId,
      paymentDate: { $gte: start, $lte: end },
    })
      .select("amount paymentDate method reference")
      .lean(),
    OperatingExpenseModel.find({
      businessId,
      status: "PAID",
      paymentDate: { $gte: start, $lte: end },
    })
      .select("amount paymentDate paymentMethod category description")
      .lean(),
  ]);

  const inflowsByMethod = {};
  const outflowsByMethod = {};
  const monthlyMap = new Map();

  const ensureMonth = (m) => {
    if (!monthlyMap.has(m)) {
      monthlyMap.set(m, {
        month: m,
        inflowsPaise: 0,
        outflowsPaise: 0,
        netCashFlowPaise: 0,
      });
    }
    return monthlyMap.get(m);
  };

  let totalInflowsPaise = 0;
  for (const r of receipts) {
    totalInflowsPaise += r.amount;
    const method = r.method || "BANK_TRANSFER";
    inflowsByMethod[method] = (inflowsByMethod[method] || 0) + r.amount;
    ensureMonth(monthKey(r.paymentDate)).inflowsPaise += r.amount;
  }

  let totalSupplierOutflowsPaise = 0;
  for (const p of billPayments) {
    totalSupplierOutflowsPaise += p.amount;
    const method = p.method || "BANK_TRANSFER";
    outflowsByMethod[method] = (outflowsByMethod[method] || 0) + p.amount;
    ensureMonth(monthKey(p.paymentDate)).outflowsPaise += p.amount;
  }

  let totalExpenseOutflowsPaise = 0;
  for (const e of paidExpenses) {
    totalExpenseOutflowsPaise += e.amount;
    const method = e.paymentMethod || "BANK_TRANSFER";
    outflowsByMethod[method] = (outflowsByMethod[method] || 0) + e.amount;
    ensureMonth(monthKey(e.paymentDate)).outflowsPaise += e.amount;
  }

  const totalOutflowsPaise = totalSupplierOutflowsPaise + totalExpenseOutflowsPaise;
  const netCashFlowPaise = totalInflowsPaise - totalOutflowsPaise;

  const monthlyCashFlow = Array.from(monthlyMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      netCashFlowPaise: m.inflowsPaise - m.outflowsPaise,
    }));

  return {
    businessName: business?.name || "ArthSphere Business",
    currency: business?.currency || "INR",
    period: {
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    },
    totalInflowsPaise,
    totalSupplierOutflowsPaise,
    totalExpenseOutflowsPaise,
    totalOutflowsPaise,
    netCashFlowPaise,
    inflowsByMethod,
    outflowsByMethod,
    monthlyCashFlow,
  };
}

/**
 * Generates Output GST vs Input Tax Credit (ITC) summary & document schedule.
 */
async function getGstSummaryReport({ businessId, from, to } = {}) {
  assertValidBusinessId(businessId);
  const { start, end } = resolveDateWindow({ from, to });

  const [business, invoices, bills] = await Promise.all([
    BusinessModel.findById(businessId).select("name currency gstin stateCode").lean(),
    InvoiceModel.find({
      businessId,
      status: { $in: ["ISSUED", "PARTIALLY_PAID", "PAID"] },
      issueDate: { $gte: start, $lte: end },
    })
      .select("invoiceNumber issueDate subtotal discountAmount taxAmount totalAmount")
      .sort({ issueDate: 1 })
      .lean(),
    SupplierBillModel.find({
      businessId,
      status: { $in: ["RECEIVED", "PARTIALLY_PAID", "PAID"] },
      issueDate: { $gte: start, $lte: end },
    })
      .select("billNumber issueDate subtotal taxAmount totalAmount")
      .sort({ issueDate: 1 })
      .lean(),
  ]);

  let outputGstPaise = 0;
  const salesDocuments = invoices.map((inv) => {
    outputGstPaise += inv.taxAmount || 0;
    return {
      documentNumber: inv.invoiceNumber,
      issueDate: new Date(inv.issueDate).toISOString().slice(0, 10),
      taxablePaise: (inv.subtotal || 0) - (inv.discountAmount || 0),
      taxPaise: inv.taxAmount || 0,
      totalPaise: inv.totalAmount || 0,
    };
  });

  let inputTaxCreditPaise = 0;
  const purchaseDocuments = bills.map((bill) => {
    inputTaxCreditPaise += bill.taxAmount || 0;
    return {
      documentNumber: bill.billNumber || String(bill._id),
      issueDate: new Date(bill.issueDate).toISOString().slice(0, 10),
      taxablePaise: bill.subtotal || 0,
      taxPaise: bill.taxAmount || 0,
      totalPaise: bill.totalAmount || 0,
    };
  });

  const netGstPayablePaise = outputGstPaise - inputTaxCreditPaise;

  return {
    businessName: business?.name || "ArthSphere Business",
    gstin: business?.gstin || null,
    stateCode: business?.stateCode || null,
    currency: business?.currency || "INR",
    period: {
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    },
    outputGstPaise,
    inputTaxCreditPaise,
    netGstPayablePaise: Math.max(0, netGstPayablePaise),
    itcCarryForwardPaise: Math.max(0, -netGstPayablePaise),
    salesDocuments,
    purchaseDocuments,
  };
}

async function buildTabularDataset({ businessId, reportType, from, to }) {
  if (!VALID_REPORT_TYPES.includes(reportType)) {
    throw new ServiceError(
      `Unsupported reportType '${reportType}'. Allowed: ${VALID_REPORT_TYPES.join(", ")}.`,
      "INVALID_REPORT_TYPE",
      400
    );
  }

  const fmtAmt = (paise) => Number(paiseToRupees(paise || 0).toFixed(2));

  if (reportType === "pnl") {
    const r = await getProfitAndLossReport({ businessId, from, to });
    return {
      title: `Profit & Loss Statement (${r.period.from} to ${r.period.to})`,
      businessName: r.businessName,
      currency: r.currency,
      filenameBase: `arthsphere-pnl-${r.period.from}-to-${r.period.to}`,
      summaryPairs: [
        ["Billed Revenue (Excl. GST)", fmtAmt(r.billedRevenueNetPaise)],
        ["Supplier Cost / COGS (Excl. GST)", fmtAmt(r.supplierCostNetPaise)],
        ["Gross Profit", fmtAmt(r.grossProfitPaise)],
        ["Operating Expenses", fmtAmt(r.operatingExpensesPaise)],
        ["Net Operating Profit", fmtAmt(r.netOperatingProfitPaise)],
        ["Profit Margin (%)", r.profitMarginPct],
      ],
      headers: [
        "Month",
        `Revenue (${r.currency})`,
        `Supplier Cost (${r.currency})`,
        `Operating Expenses (${r.currency})`,
        `Net Profit (${r.currency})`,
      ],
      rows: r.monthlyBreakdown.map((m) => [
        m.month,
        fmtAmt(m.revenuePaise),
        fmtAmt(m.supplierCostPaise),
        fmtAmt(m.operatingExpensePaise),
        fmtAmt(m.netProfitPaise),
      ]),
    };
  }

  if (reportType === "cashflow") {
    const r = await getDirectCashFlowReport({ businessId, from, to });
    return {
      title: `Direct Cash-Flow Statement (${r.period.from} to ${r.period.to})`,
      businessName: r.businessName,
      currency: r.currency,
      filenameBase: `arthsphere-cashflow-${r.period.from}-to-${r.period.to}`,
      summaryPairs: [
        ["Total Operating Inflows", fmtAmt(r.totalInflowsPaise)],
        ["Supplier Bill Outflows", fmtAmt(r.totalSupplierOutflowsPaise)],
        ["Operating Expense Outflows", fmtAmt(r.totalExpenseOutflowsPaise)],
        ["Total Outflows", fmtAmt(r.totalOutflowsPaise)],
        ["Net Cash Flow", fmtAmt(r.netCashFlowPaise)],
      ],
      headers: [
        "Month",
        `Cash Inflows (${r.currency})`,
        `Cash Outflows (${r.currency})`,
        `Net Cash Flow (${r.currency})`,
      ],
      rows: r.monthlyCashFlow.map((m) => [
        m.month,
        fmtAmt(m.inflowsPaise),
        fmtAmt(m.outflowsPaise),
        fmtAmt(m.netCashFlowPaise),
      ]),
    };
  }

  if (reportType === "gst") {
    const r = await getGstSummaryReport({ businessId, from, to });
    return {
      title: `GST Output & ITC Summary (${r.period.from} to ${r.period.to})`,
      businessName: r.businessName,
      currency: r.currency,
      filenameBase: `arthsphere-gst-${r.period.from}-to-${r.period.to}`,
      summaryPairs: [
        ["GSTIN", r.gstin || "Not Configured"],
        ["Output GST", fmtAmt(r.outputGstPaise)],
        ["Input Tax Credit (ITC)", fmtAmt(r.inputTaxCreditPaise)],
        ["Net GST Payable", fmtAmt(r.netGstPayablePaise)],
        ["ITC Carry Forward", fmtAmt(r.itcCarryForwardPaise)],
      ],
      headers: [
        "Type",
        "Document Number",
        "Issue Date",
        `Taxable Value (${r.currency})`,
        `GST Amount (${r.currency})`,
        `Total (${r.currency})`,
      ],
      rows: [
        ...r.salesDocuments.map((d) => [
          "OUTPUT_SALE",
          d.documentNumber,
          d.issueDate,
          fmtAmt(d.taxablePaise),
          fmtAmt(d.taxPaise),
          fmtAmt(d.totalPaise),
        ]),
        ...r.purchaseDocuments.map((d) => [
          "INPUT_PURCHASE",
          d.documentNumber,
          d.issueDate,
          fmtAmt(d.taxablePaise),
          fmtAmt(d.taxPaise),
          fmtAmt(d.totalPaise),
        ]),
      ],
    };
  }

  const summary = await getLedgerSummary({ businessId });
  const c = summary.currency || "INR";
  const arBuckets = summary.accountsReceivable?.agingBuckets || {};
  const apBuckets = summary.accountsPayable?.agingBuckets || {};
  return {
    title: `AR / AP Aging Snapshot (${summary.asOf.slice(0, 10)})`,
    businessName: "ArthSphere Business",
    currency: c,
    filenameBase: `arthsphere-aging-${summary.asOf.slice(0, 10)}`,
    summaryPairs: [
      ["Current Cash Balance", fmtAmt(summary.cashPosition?.currentCashBalancePaise)],
      ["Total Accounts Receivable", fmtAmt(summary.accountsReceivable?.totalOutstandingPaise)],
      ["Total Accounts Payable", fmtAmt(summary.accountsPayable?.totalOutstandingPaise)],
      ["Projected Net Working Cash", fmtAmt(summary.projectedNetWorkingCashPaise)],
    ],
    headers: ["Aging Bucket", `Accounts Receivable (${c})`, `Accounts Payable (${c})`],
    rows: [
      ["Current (Not Due)", fmtAmt(arBuckets.current), fmtAmt(apBuckets.current)],
      ["1 - 30 Days Overdue", fmtAmt(arBuckets.days1To30), fmtAmt(apBuckets.days1To30)],
      ["31 - 60 Days Overdue", fmtAmt(arBuckets.days31To60), fmtAmt(apBuckets.days31To60)],
      ["61+ Days Overdue", fmtAmt(arBuckets.days61Plus), fmtAmt(apBuckets.days61Plus)],
    ],
  };
}

/**
 * Exports a normalized financial statement in CSV, styled multi-sheet XLSX, or PDF format.
 */
async function exportFinancialReport({
  businessId,
  reportType = "pnl",
  format = "csv",
  from,
  to,
}) {
  if (!VALID_EXPORT_FORMATS.includes(format)) {
    throw new ServiceError(
      `Unsupported export format '${format}'. Allowed: ${VALID_EXPORT_FORMATS.join(", ")}.`,
      "INVALID_EXPORT_FORMAT",
      400
    );
  }

  const dataset = await buildTabularDataset({ businessId, reportType, from, to });

  if (format === "csv") {
    const lines = [
      [dataset.businessName, dataset.title].map(escapeCsvCell).join(","),
      "",
      ["Metric", `Value (${dataset.currency})`].map(escapeCsvCell).join(","),
      ...dataset.summaryPairs.map((pair) => pair.map(escapeCsvCell).join(",")),
      "",
      dataset.headers.map(escapeCsvCell).join(","),
      ...dataset.rows.map((row) => row.map(escapeCsvCell).join(",")),
    ];
    return {
      buffer: Buffer.from(lines.join("\n"), "utf8"),
      contentType: "text/csv; charset=utf-8",
      filename: `${dataset.filenameBase}.csv`,
    };
  }

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "ArthSphere";
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet("Summary");
    summarySheet.addRow([dataset.businessName]);
    summarySheet.addRow([dataset.title]);
    summarySheet.addRow([]);
    const sumHeader = summarySheet.addRow(["Metric", `Value (${dataset.currency})`]);
    sumHeader.font = { bold: true };
    for (const pair of dataset.summaryPairs) {
      summarySheet.addRow(pair);
    }
    summarySheet.columns = [{ width: 34 }, { width: 22 }];

    const detailSheet = workbook.addWorksheet("Breakdown");
    const hdrRow = detailSheet.addRow(dataset.headers);
    hdrRow.font = { bold: true };
    for (const row of dataset.rows) {
      detailSheet.addRow(row);
    }
    detailSheet.columns = dataset.headers.map(() => ({ width: 22 }));

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    return {
      buffer,
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      filename: `${dataset.filenameBase}.xlsx`,
    };
  }

  // PDF Export
  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 45 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(16).fillColor("#0F172A").text(dataset.businessName);
    doc.fontSize(12).fillColor("#2563EB").text(dataset.title);
    doc.fontSize(9).fillColor("#64748B").text(`Currency: ${dataset.currency} | Generated by ArthSphere`);
    doc.moveDown(1);

    doc.fontSize(11).fillColor("#0F172A").text("Executive Summary", { underline: true });
    doc.moveDown(0.4);
    for (const [k, v] of dataset.summaryPairs) {
      doc.fontSize(9.5).fillColor("#334155").text(`${k}: ${v}`);
    }

    doc.moveDown(1);
    doc.fontSize(11).fillColor("#0F172A").text("Detailed Schedule", { underline: true });
    doc.moveDown(0.4);
    doc.fontSize(8.5).fillColor("#0F172A").text(dataset.headers.join(" | "));
    doc.moveTo(45, doc.y + 2).lineTo(545, doc.y + 2).stroke("#CBD5E1");
    doc.moveDown(0.4);

    if (dataset.rows.length === 0) {
      doc.fontSize(9).fillColor("#64748B").text("No transactions recorded in selected period.");
    } else {
      for (const row of dataset.rows) {
        doc.fontSize(8.5).fillColor("#334155").text(row.join(" | "));
      }
    }

    doc.end();
  });

  return {
    buffer,
    contentType: "application/pdf",
    filename: `${dataset.filenameBase}.pdf`,
  };
}

module.exports = {
  getProfitAndLossReport,
  getDirectCashFlowReport,
  getGstSummaryReport,
  exportFinancialReport,
};
