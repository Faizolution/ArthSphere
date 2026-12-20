const mongoose = require("mongoose");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { RecurringRuleModel } = require("../model/RecurringRuleModel");
const { ForecastSnapshotModel } = require("../model/ForecastSnapshotModel");
const { getLedgerSummary } = require("./ledgerSummaryService");
const { assertValidBusinessId } = require("./businessIntegrityService");
const { ServiceError } = require("../utils/ServiceError");

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function getMlServiceUrl() {
  return process.env.ML_SERVICE_URL || "http://127.0.0.1:8001";
}

async function callMlService(path, body, timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getMlServiceUrl()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`ML service HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function advanceDateByFrequency(dt, frequency) {
  const next = new Date(dt);
  if (frequency === "WEEKLY") next.setUTCDate(next.getUTCDate() + 7);
  else if (frequency === "QUARTERLY") next.setUTCMonth(next.getUTCMonth() + 3);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

function getNextGst20thDate(asOfDate) {
  const d = new Date(asOfDate);
  const candidate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 20));
  if (candidate.getTime() <= d.getTime()) {
    candidate.setUTCMonth(candidate.getUTCMonth() + 1);
  }
  return candidate;
}

/**
 * Aggregates exact integer-paise open receivables, payables, recurring schedules,
 * GST-20th obligation, and customer historical payment delays, applying optional
 * counterfactual What-If simulation overrides.
 */
async function buildForecastPayload({
  businessId,
  asOfDate = new Date(),
  simulation = {},
}) {
  assertValidBusinessId(businessId);
  const bizObjId = new mongoose.Types.ObjectId(String(businessId));
  const horizonEnd = new Date(asOfDate.getTime() + 91 * MS_PER_DAY);

  const [
    ledger,
    openInvoices,
    receiptAgg,
    openBills,
    billPayAgg,
    unpaidExpenses,
    recurringRules,
    paidInvoicesHistory,
  ] = await Promise.all([
    getLedgerSummary({ businessId, now: asOfDate }),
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
    RecurringRuleModel.find({
      businessId: bizObjId,
      isActive: true,
    }).lean(),
    PaymentReceiptModel.aggregate([
      { $match: { businessId: bizObjId } },
      {
        $lookup: {
          from: InvoiceModel.collection.name,
          localField: "invoiceId",
          foreignField: "_id",
          as: "inv",
        },
      },
      { $unwind: "$inv" },
      {
        $project: {
          customerId: "$inv.customerId",
          amountPaise: "$amount",
          daysLate: {
            $max: [
              0,
              {
                $divide: [
                  { $subtract: ["$paymentDate", "$inv.dueDate"] },
                  MS_PER_DAY,
                ],
              },
            ],
          },
        },
      },
    ]),
  ]);

  const customerIds = Array.from(
    new Set(openInvoices.map((i) => String(i.customerId)))
  );
  const customers =
    customerIds.length > 0
      ? await CustomerModel.find({
          businessId: bizObjId,
          _id: { $in: customerIds },
        }).lean()
      : [];
  const custMap = new Map(customers.map((c) => [String(c._id), c.name]));

  const invPaidMap = new Map(receiptAgg.map((r) => [String(r._id), r.settled]));
  const billPaidMap = new Map(billPayAgg.map((r) => [String(r._id), r.settled]));

  const invoiceDelayShifts = simulation.invoiceDelayShifts || {};
  const billDeferrals = simulation.billDeferrals || {};
  const earlyDiscountPct = Number(simulation.earlyPaymentDiscountPct) || 0;
  const extraMonthlyExpensePaise = Number(simulation.extraMonthlyExpensePaise) || 0;

  const formattedInvoices = openInvoices
    .map((inv) => {
      const baseOutstanding = Math.max(
        0,
        inv.totalAmount - (invPaidMap.get(String(inv._id)) || 0)
      );
      const discountedOutstanding =
        earlyDiscountPct > 0
          ? Math.round(baseOutstanding * (1 - earlyDiscountPct / 100))
          : baseOutstanding;

      const cid = String(inv.customerId);
      const shiftDays =
        Number(invoiceDelayShifts[String(inv._id)] ?? invoiceDelayShifts[cid] ?? 0) -
        (earlyDiscountPct > 0 ? 7 : 0);

      return {
        invoice_id: String(inv._id),
        invoice_number: inv.invoiceNumber,
        customer_id: cid,
        customer_name: custMap.get(cid) || "Customer",
        outstanding_paise: discountedOutstanding,
        due_date: new Date(inv.dueDate).toISOString(),
        manual_delay_shift_days: shiftDays,
      };
    })
    .filter((i) => i.outstanding_paise > 0);

  const scheduledOutflows = [];

  for (const bill of openBills) {
    const outstanding = Math.max(
      0,
      bill.totalAmount - (billPaidMap.get(String(bill._id)) || 0)
    );
    if (outstanding <= 0) continue;
    const deferDays = Number(billDeferrals[String(bill._id)] || 0);
    const dueDt = new Date(
      new Date(bill.dueDate).getTime() + deferDays * MS_PER_DAY
    );
    scheduledOutflows.push({
      source_type: "SUPPLIER_BILL",
      entity_id: String(bill._id),
      label: bill.billNumber || "Supplier Bill",
      amount_paise: outstanding,
      due_date: dueDt.toISOString(),
    });
  }

  for (const exp of unpaidExpenses) {
    scheduledOutflows.push({
      source_type: "OPERATING_EXPENSE",
      entity_id: String(exp._id),
      label: exp.description,
      amount_paise: exp.amount,
      due_date: new Date(exp.dueDate || exp.expenseDate).toISOString(),
    });
  }

  // Expand active recurring expense rules across the 13-week horizon
  for (const rule of recurringRules) {
    if (rule.ruleType !== "OPERATING_EXPENSE" || !rule.amount) continue;
    let cursor = new Date(rule.nextRunDate);
    if (cursor.getTime() < asOfDate.getTime()) cursor = new Date(asOfDate);
    let safety = 0;
    while (cursor.getTime() <= horizonEnd.getTime() && safety < 14) {
      scheduledOutflows.push({
        source_type: "RECURRING_EXPENSE",
        entity_id: String(rule._id),
        label: `${rule.title} (${rule.frequency})`,
        amount_paise: rule.amount,
        due_date: cursor.toISOString(),
      });
      cursor = advanceDateByFrequency(cursor, rule.frequency);
      safety += 1;
    }
  }

  // Model upcoming monthly GST outflow on the 20th if net GST payable > 0
  if (ledger.gstSummary.netGstPayablePaise > 0) {
    const gstDue = getNextGst20thDate(asOfDate);
    if (gstDue.getTime() <= horizonEnd.getTime()) {
      scheduledOutflows.push({
        source_type: "GST_OUTFLOW",
        entity_id: "gst-gstr3b",
        label: "Projected Net GST (GSTR-3B) Liability",
        amount_paise: ledger.gstSummary.netGstPayablePaise,
        due_date: gstDue.toISOString(),
      });
    }
  }

  // Optional counterfactual extra monthly expense
  if (extraMonthlyExpensePaise > 0) {
    for (let m = 0; m < 3; m++) {
      const dt = new Date(asOfDate.getTime() + (m * 30 + 7) * MS_PER_DAY);
      scheduledOutflows.push({
        source_type: "SIMULATED_EXPENSE",
        entity_id: `sim-exp-${m}`,
        label: "Simulated New Monthly Obligation",
        amount_paise: extraMonthlyExpensePaise,
        due_date: dt.toISOString(),
      });
    }
  }

  return {
    as_of_date: asOfDate.toISOString(),
    current_cash_paise: ledger.cashPosition.currentCashBalancePaise,
    safety_threshold_paise: ledger.cashPosition.safetyThresholdPaise,
    open_invoices: formattedInvoices,
    scheduled_outflows: scheduledOutflows,
    customer_delay_history: paidInvoicesHistory.map((h) => ({
      customer_id: String(h.customerId),
      days_late: Math.round(h.daysLate * 10) / 10,
      amount_paise: h.amountPaise,
    })),
    weekly_cash_history: [],
    currency: ledger.currency,
  };
}

/**
 * Deterministic Node.js hybrid fallback used only when Python ml-service is unreachable.
 */
function runNodeHybridFallback(payload) {
  const asOf = new Date(payload.as_of_date);
  const currentCash = payload.current_cash_paise;
  const safety = payload.safety_threshold_paise;

  const avgByCustomer = new Map();
  const countsByCustomer = new Map();
  let globalSum = 0;
  for (const h of payload.customer_delay_history || []) {
    globalSum += h.days_late;
    avgByCustomer.set(h.customer_id, (avgByCustomer.get(h.customer_id) || 0) + h.days_late);
    countsByCustomer.set(h.customer_id, (countsByCustomer.get(h.customer_id) || 0) + 1);
  }
  const globalMean =
    payload.customer_delay_history?.length > 0
      ? globalSum / payload.customer_delay_history.length
      : 3;

  const inflowsByWeek = Array(13).fill(0);
  const p10InflowsByWeek = Array(13).fill(0);
  const p90InflowsByWeek = Array(13).fill(0);
  const delayedDrivers = [];

  for (const inv of payload.open_invoices || []) {
    const n = countsByCustomer.get(inv.customer_id) || 0;
    const mean =
      n > 0 ? (avgByCustomer.get(inv.customer_id) + 2 * globalMean) / (n + 2) : globalMean;
    const expectedDelay = Math.max(0, mean + (inv.manual_delay_shift_days || 0));
    const baseDt =
      new Date(inv.due_date) > asOf ? new Date(inv.due_date) : asOf;

    const bucket = (dt, arr) => {
      const days = (dt.getTime() - asOf.getTime()) / MS_PER_DAY;
      if (days <= 91) {
        const w = Math.max(0, Math.min(12, Math.floor(days / 7)));
        arr[w] += inv.outstanding_paise;
      }
    };

    bucket(new Date(baseDt.getTime() + expectedDelay * MS_PER_DAY), inflowsByWeek);
    bucket(new Date(baseDt.getTime() + (expectedDelay + 10) * MS_PER_DAY), p10InflowsByWeek);
    bucket(new Date(baseDt.getTime() + Math.max(0, expectedDelay - 3) * MS_PER_DAY), p90InflowsByWeek);

    if (expectedDelay >= 3) {
      delayedDrivers.push({
        driverType: "DELAYED_RECEIVABLE",
        entityId: inv.invoice_id,
        label: `${inv.invoice_number} (${inv.customer_name})`,
        impactPaise: inv.outstanding_paise,
        predictedDelayDays: Math.round(expectedDelay * 10) / 10,
        reason: `Predicted +${Math.round(expectedDelay * 10) / 10}d collection delay`,
      });
    }
  }

  const outflowsByWeek = Array(13).fill(0);
  const outflowItems = [];
  for (const out of payload.scheduled_outflows || []) {
    const days = (new Date(out.due_date).getTime() - asOf.getTime()) / MS_PER_DAY;
    const w = Math.max(0, Math.min(12, Math.floor(days / 7)));
    outflowsByWeek[w] += out.amount_paise;
    outflowItems.push({ ...out, weekNumber: w + 1 });
  }

  let runP10 = currentCash;
  let runP50 = currentCash;
  let runP90 = currentCash;
  const weeks = [];
  const deficitWeeks = [];

  for (let w = 0; w < 13; w++) {
    runP10 = runP10 + p10InflowsByWeek[w] - outflowsByWeek[w];
    runP50 = runP50 + inflowsByWeek[w] - outflowsByWeek[w];
    runP90 = runP90 + p90InflowsByWeek[w] - outflowsByWeek[w];

    const p10 = Math.min(runP10, runP50);
    const p90 = Math.max(runP90, runP50);
    const weekStart = new Date(asOf.getTime() + w * 7 * MS_PER_DAY);
    const weekEnd = new Date(weekStart.getTime() + 6 * MS_PER_DAY);

    if (runP50 < safety) deficitWeeks.push(w + 1);
    weeks.push({
      weekNumber: w + 1,
      weekStart: weekStart.toISOString().slice(0, 10),
      weekEnd: weekEnd.toISOString().slice(0, 10),
      expectedInflowPaise: inflowsByWeek[w],
      scheduledOutflowPaise: outflowsByWeek[w],
      p10ClosingPaise: p10,
      p50ClosingPaise: runP50,
      p90ClosingPaise: p90,
      isDeficitP50: runP50 < safety,
      isDeficitP10: p10 < safety,
    });
  }

  const targetWeek = deficitWeeks[0] || 4;
  const drivers = [
    ...outflowItems
      .filter((o) => o.weekNumber <= targetWeek)
      .sort((a, b) => b.amount_paise - a.amount_paise)
      .slice(0, 4)
      .map((o) => ({
        driverType: o.source_type,
        entityId: o.entity_id,
        label: o.label,
        impactPaise: o.amount_paise,
        weekNumber: o.weekNumber,
        reason: `Outflow due in Week ${o.weekNumber}`,
      })),
    ...delayedDrivers.sort((a, b) => b.impactPaise - a.impactPaise).slice(0, 3),
  ];

  return {
    engine: "node-hybrid-fallback",
    modelDetails: {
      delayModel: "EmpiricalBayesFallback",
      simulationDraws: 0,
      historicalReceiptSamples: payload.customer_delay_history?.length || 0,
    },
    currentCashBalancePaise: currentCash,
    safetyThresholdPaise: safety,
    minProjectedP50Paise: Math.min(...weeks.map((w) => w.p50ClosingPaise)),
    deficitWeeks,
    weeks,
    deficitDrivers: drivers,
  };
}

async function run13WeekForecast({
  businessId,
  asOfDate = new Date(),
  simulation = {},
}) {
  const payload = await buildForecastPayload({
    businessId,
    asOfDate,
    simulation,
  });

  let result;
  try {
    result = await callMlService("/predict/cashflow-13w", payload);
  } catch (_) {
    result = runNodeHybridFallback(payload);
  }

  return {
    asOf: payload.as_of_date,
    currency: payload.currency,
    ...result,
  };
}

async function simulateWhatIf({
  businessId,
  simulation = {},
  asOfDate = new Date(),
}) {
  const [baseline, simulated] = await Promise.all([
    run13WeekForecast({ businessId, asOfDate, simulation: {} }),
    run13WeekForecast({ businessId, asOfDate, simulation }),
  ]);

  const eliminatedDeficits = baseline.deficitWeeks.filter(
    (w) => !simulated.deficitWeeks.includes(w)
  );
  const addedDeficits = simulated.deficitWeeks.filter(
    (w) => !baseline.deficitWeeks.includes(w)
  );

  return {
    baseline,
    simulated,
    comparison: {
      minCashDeltaPaise:
        simulated.minProjectedP50Paise - baseline.minProjectedP50Paise,
      baselineDeficitWeeks: baseline.deficitWeeks,
      simulatedDeficitWeeks: simulated.deficitWeeks,
      deficitWeeksEliminated: eliminatedDeficits,
      deficitWeeksAdded: addedDeficits,
    },
  };
}

async function getAnomalies({ businessId }) {
  assertValidBusinessId(businessId);
  const bizObjId = new mongoose.Types.ObjectId(String(businessId));

  const expenses = await OperatingExpenseModel.find({
    businessId: bizObjId,
    status: { $ne: "CANCELLED" },
  })
    .sort({ expenseDate: -1 })
    .limit(200)
    .lean();

  const txns = expenses.map((e) => ({
    id: String(e._id),
    entity_type: "OperatingExpense",
    description: e.description,
    category: e.category,
    amount_paise: e.amount,
    date: new Date(e.expenseDate).toISOString(),
  }));

  try {
    return await callMlService("/detect/anomalies", { transactions: txns });
  } catch (_) {
    // MAD Z-score + duplicate fallback
    if (txns.length === 0) return { anomalyCount: 0, anomalies: [] };
    const sorted = [...txns.map((t) => t.amount_paise)].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const devs = sorted.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
    const mad = devs[Math.floor(devs.length / 2)];

    const anomalies = [];
    for (const t of txns) {
      const z = mad > 0 ? (0.6745 * Math.abs(t.amount_paise - median)) / mad : 0;
      if ((mad > 0 && z >= 3.5 && t.amount_paise > median) || (mad === 0 && median > 0 && t.amount_paise >= median * 3)) {
        anomalies.push({
          id: t.id,
          entityType: t.entity_type,
          description: t.description,
          category: t.category,
          amountPaise: t.amount_paise,
          date: t.date,
          severity: "HIGH",
          reasons: ["Statistical spend outlier above typical baseline"],
        });
      }
    }
    return { anomalyCount: anomalies.length, anomalies };
  }
}

async function suggestExpenseCategory({ businessId, description }) {
  assertValidBusinessId(businessId);
  if (!description || !String(description).trim()) {
    throw new ServiceError("Description is required.", "VALIDATION_FAILED", 400);
  }
  const history = await OperatingExpenseModel.find({ businessId })
    .select("description category")
    .limit(50)
    .lean();

  try {
    return await callMlService("/suggest/expense-category", {
      description: String(description).trim(),
      historical_examples: history.map((h) => ({
        description: h.description,
        category: h.category,
      })),
    });
  } catch (_) {
    const text = String(description).toLowerCase();
    const rules = [
      [/rent|lease|godown|warehouse/, "RENT"],
      [/electric|power|water|internet|broadband/, "UTILITIES"],
      [/salary|payroll|wages|bonus/, "PAYROLL"],
      [/freight|transport|courier|diesel|shipping/, "LOGISTICS"],
      [/gst|tax|fee|stamp/, "TAXES_AND_FEES"],
      [/repair|maintenance|plumber|ac/, "MAINTENANCE"],
      [/insurance|policy|premium/, "INSURANCE"],
    ];
    for (const [regex, cat] of rules) {
      if (regex.test(text)) return { suggestedCategory: cat, confidence: 0.75 };
    }
    return { suggestedCategory: "MISCELLANEOUS", confidence: 0.5 };
  }
}

async function saveForecastSnapshot({ businessId, asOfDate = new Date() }) {
  const forecast = await run13WeekForecast({ businessId, asOfDate });
  const doc = await ForecastSnapshotModel.create({
    businessId,
    asOfDate,
    engine: forecast.engine,
    safetyThresholdPaise: forecast.safetyThresholdPaise,
    weeks: forecast.weeks.map((w) => ({
      weekNumber: w.weekNumber,
      weekStart: w.weekStart,
      weekEnd: w.weekEnd,
      p10ClosingPaise: w.p10ClosingPaise,
      p50ClosingPaise: w.p50ClosingPaise,
      p90ClosingPaise: w.p90ClosingPaise,
    })),
  });
  return doc.toObject();
}

async function evaluateForecastAccuracy({ businessId, asOfDate = new Date() }) {
  assertValidBusinessId(businessId);
  const [snapshots, ledger] = await Promise.all([
    ForecastSnapshotModel.find({ businessId })
      .sort({ asOfDate: -1 })
      .limit(10)
      .lean(),
    getLedgerSummary({ businessId, now: asOfDate }),
  ]);

  const actualCash = ledger.cashPosition.currentCashBalancePaise;
  const evaluated = snapshots.map((snap) => {
    const week1 = snap.weeks[0];
    const predicted = week1 ? week1.p50ClosingPaise : actualCash;
    const absError = Math.abs(actualCash - predicted);
    const pctError =
      actualCash !== 0
        ? Math.min(100, Math.round((absError / Math.abs(actualCash)) * 1000) / 10)
        : 0;
    return {
      snapshotId: String(snap._id),
      asOfDate: snap.asOfDate,
      engine: snap.engine,
      predictedWeek1Paise: predicted,
      actualCurrentCashPaise: actualCash,
      apePct: pctError,
    };
  });

  const avgMapePct =
    evaluated.length > 0
      ? Math.round(
          (evaluated.reduce((s, e) => s + e.apePct, 0) / evaluated.length) * 10
        ) / 10
      : null;

  return {
    snapshotCount: snapshots.length,
    averageMapePct: avgMapePct,
    snapshots: evaluated,
  };
}

module.exports = {
  buildForecastPayload,
  run13WeekForecast,
  simulateWhatIf,
  getAnomalies,
  suggestExpenseCategory,
  saveForecastSnapshot,
  evaluateForecastAccuracy,
};
