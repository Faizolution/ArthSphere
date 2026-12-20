const mongoose = require("mongoose");
const { BusinessModel } = require("../model/BusinessModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { resolveBusinessMonetaryAmounts } = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");
const { assertValidBusinessId } = require("./businessIntegrityService");

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Shared DB-side aging & tax aggregation pipeline for both AR (Invoice) and AP (SupplierBill).
 * Eliminates duplicating pipeline stages while keeping all sums in exact integer paise.
 */
function buildObligationSummaryPipeline({
  bizObjId,
  paymentCollection,
  paymentForeignField,
  activeStatuses,
  now,
}) {
  const d30Ago = new Date(now.getTime() - 30 * MS_PER_DAY);
  const d60Ago = new Date(now.getTime() - 60 * MS_PER_DAY);

  return [
    {
      $match: {
        businessId: bizObjId,
        status: { $nin: ["DRAFT", "CANCELLED"] },
      },
    },
    {
      $lookup: {
        from: paymentCollection,
        let: { docId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$businessId", bizObjId] },
                  { $eq: [`$${paymentForeignField}`, "$$docId"] },
                ],
              },
            },
          },
          { $group: { _id: null, settledPaise: { $sum: "$amount" } } },
        ],
        as: "settled",
      },
    },
    {
      $addFields: {
        settledPaise: {
          $ifNull: [{ $arrayElemAt: ["$settled.settledPaise", 0] }, 0],
        },
      },
    },
    {
      $addFields: {
        outstandingPaise: {
          $cond: [
            { $in: ["$status", activeStatuses] },
            { $max: [0, { $subtract: ["$totalAmount", "$settledPaise"] }] },
            0,
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        totalTaxPaise: { $sum: "$taxAmount" },
        totalDocumentPaise: { $sum: "$totalAmount" },
        outstandingPaise: { $sum: "$outstandingPaise" },
        activeCount: {
          $sum: {
            $cond: [{ $gt: ["$outstandingPaise", 0] }, 1, 0],
          },
        },
        currentPaise: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $gt: ["$outstandingPaise", 0] },
                  { $gte: ["$dueDate", now] },
                ],
              },
              "$outstandingPaise",
              0,
            ],
          },
        },
        overdue1To30Paise: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $gt: ["$outstandingPaise", 0] },
                  { $lt: ["$dueDate", now] },
                  { $gte: ["$dueDate", d30Ago] },
                ],
              },
              "$outstandingPaise",
              0,
            ],
          },
        },
        overdue31To60Paise: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $gt: ["$outstandingPaise", 0] },
                  { $lt: ["$dueDate", d30Ago] },
                  { $gte: ["$dueDate", d60Ago] },
                ],
              },
              "$outstandingPaise",
              0,
            ],
          },
        },
        overdue61PlusPaise: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $gt: ["$outstandingPaise", 0] },
                  { $lt: ["$dueDate", d60Ago] },
                ],
              },
              "$outstandingPaise",
              0,
            ],
          },
        },
      },
    },
  ];
}

function extractAgingSummary(aggRows) {
  const row = aggRows[0] || {};
  const currentPaise = row.currentPaise || 0;
  const overdue1To30Paise = row.overdue1To30Paise || 0;
  const overdue31To60Paise = row.overdue31To60Paise || 0;
  const overdue61PlusPaise = row.overdue61PlusPaise || 0;
  const overduePaise =
    overdue1To30Paise + overdue31To60Paise + overdue61PlusPaise;

  return {
    totalDocumentPaise: row.totalDocumentPaise || 0,
    totalTaxPaise: row.totalTaxPaise || 0,
    outstandingPaise: row.outstandingPaise || 0,
    overduePaise,
    activeCount: row.activeCount || 0,
    agingBuckets: {
      currentPaise,
      overdue1To30Paise,
      overdue31To60Paise,
      overdue61PlusPaise,
    },
  };
}

/**
 * Computes authoritative working-capital, cash balance, AR/AP aging, and GST
 * summaries strictly obeying all 10 invariants in Backend/docs/financial-data-model.md.
 */
async function getLedgerSummary({ businessId, now = new Date() }) {
  assertValidBusinessId(businessId);
  const bizObjId = new mongoose.Types.ObjectId(String(businessId));

  const business = await BusinessModel.findById(bizObjId).lean();
  if (!business) {
    throw new ServiceError("Business not found.", "BUSINESS_NOT_FOUND", 404);
  }

  let resolvedMonetary;
  try {
    resolvedMonetary = resolveBusinessMonetaryAmounts(business);
  } catch (err) {
    if (err.code === "LEGACY_MONETARY_UNIT_CONVERSION_REQUIRED") {
      throw new ServiceError(
        err.message,
        "LEGACY_MONETARY_UNIT_CONVERSION_REQUIRED",
        409
      );
    }
    throw err;
  }

  const [receiptAgg, billPayAgg, expenseAgg, arAgg, apAgg] = await Promise.all([
    PaymentReceiptModel.aggregate([
      { $match: { businessId: bizObjId } },
      {
        $group: {
          _id: null,
          totalPaise: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
    SupplierBillPaymentModel.aggregate([
      { $match: { businessId: bizObjId } },
      {
        $group: {
          _id: null,
          totalPaise: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
    OperatingExpenseModel.aggregate([
      { $match: { businessId: bizObjId, status: { $ne: "CANCELLED" } } },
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
        },
      },
    ]),
    InvoiceModel.aggregate(
      buildObligationSummaryPipeline({
        bizObjId,
        paymentCollection: PaymentReceiptModel.collection.name,
        paymentForeignField: "invoiceId",
        activeStatuses: ["ISSUED", "PARTIALLY_PAID"],
        now,
      })
    ),
    SupplierBillModel.aggregate(
      buildObligationSummaryPipeline({
        bizObjId,
        paymentCollection: SupplierBillPaymentModel.collection.name,
        paymentForeignField: "supplierBillId",
        activeStatuses: ["RECEIVED", "PARTIALLY_PAID"],
        now,
      })
    ),
  ]);

  const cashInflowsPaise = receiptAgg[0]?.totalPaise || 0;
  const receiptCount = receiptAgg[0]?.count || 0;
  const supplierOutflowsPaise = billPayAgg[0]?.totalPaise || 0;
  const billPaymentCount = billPayAgg[0]?.count || 0;

  let paidExpensesPaise = 0;
  let unpaidExpensesPaise = 0;
  let overdueUnpaidExpensesPaise = 0;
  for (const row of expenseAgg) {
    if (row._id === "PAID") paidExpensesPaise = row.totalPaise;
    if (row._id === "UNPAID") {
      unpaidExpensesPaise = row.totalPaise;
      overdueUnpaidExpensesPaise = row.overduePaise;
    }
  }

  const totalCashOutflowsPaise = supplierOutflowsPaise + paidExpensesPaise;
  const currentCashBalancePaise =
    resolvedMonetary.openingCashBalancePaise +
    cashInflowsPaise -
    totalCashOutflowsPaise;

  const headroomPaise =
    currentCashBalancePaise - resolvedMonetary.safetyThresholdPaise;

  const arSummary = extractAgingSummary(arAgg);
  const apSummary = extractAgingSummary(apAgg);

  const totalPayablesPaise = apSummary.outstandingPaise + unpaidExpensesPaise;
  const projectedNetWorkingCashPaise =
    currentCashBalancePaise + arSummary.outstandingPaise - totalPayablesPaise;

  const outputGstPaise = arSummary.totalTaxPaise;
  const inputTaxCreditPaise = apSummary.totalTaxPaise;
  const netGstPayablePaise = outputGstPaise - inputTaxCreditPaise;

  return {
    asOf: now.toISOString(),
    currency: business.currency || "INR",
    monetaryUnit: "PAISE",
    cashPosition: {
      openingCashBalancePaise: resolvedMonetary.openingCashBalancePaise,
      cashInflowsPaise,
      supplierOutflowsPaise,
      paidExpensesPaise,
      totalCashOutflowsPaise,
      currentCashBalancePaise,
      safetyThresholdPaise: resolvedMonetary.safetyThresholdPaise,
      headroomPaise,
      isBelowSafetyThreshold: currentCashBalancePaise < resolvedMonetary.safetyThresholdPaise,
      receiptCount,
      billPaymentCount,
    },
    accountsReceivable: {
      totalInvoicedPaise: arSummary.totalDocumentPaise,
      outstandingPaise: arSummary.outstandingPaise,
      overduePaise: arSummary.overduePaise,
      activeInvoiceCount: arSummary.activeCount,
      agingBuckets: arSummary.agingBuckets,
    },
    accountsPayable: {
      totalBilledPaise: apSummary.totalDocumentPaise,
      billsOutstandingPaise: apSummary.outstandingPaise,
      billsOverduePaise: apSummary.overduePaise,
      activeBillCount: apSummary.activeCount,
      unpaidExpensesPaise,
      overdueUnpaidExpensesPaise,
      totalPayablesPaise,
      agingBuckets: apSummary.agingBuckets,
    },
    projectedNetWorkingCashPaise,
    gstSummary: {
      outputGstPaise,
      inputTaxCreditPaise,
      netGstPayablePaise,
    },
  };
}

module.exports = { getLedgerSummary };
