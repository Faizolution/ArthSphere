require("dotenv").config();

const mongoose = require("mongoose");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const { SupplierBillPaymentModel } = require("../model/SupplierBillPaymentModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { RecurringRuleModel } = require("../model/RecurringRuleModel");
const { ForecastSnapshotModel } = require("../model/ForecastSnapshotModel");
const { AuditLogModel } = require("../model/AuditLogModel");

function daysOffset(days) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

async function ensureCustomer(businessId, payload) {
  const existing = await CustomerModel.findOne({
    businessId,
    name: payload.name,
  });
  if (existing) return existing;
  return CustomerModel.create({ businessId, ...payload });
}

async function ensureSupplier(businessId, payload) {
  const existing = await SupplierModel.findOne({
    businessId,
    name: payload.name,
  });
  if (existing) return existing;
  return SupplierModel.create({ businessId, ...payload });
}

async function ensureInvoiceWithReceipt(businessId, invoiceData, receipts = []) {
  let inv = await InvoiceModel.findOne({
    businessId,
    invoiceNumber: invoiceData.invoiceNumber,
  });
  if (!inv) {
    inv = await InvoiceModel.create({ businessId, ...invoiceData });
  }
  for (const r of receipts) {
    const exists = await PaymentReceiptModel.findOne({
      businessId,
      invoiceId: inv._id,
      reference: r.reference,
    });
    if (!exists) {
      await PaymentReceiptModel.create({
        businessId,
        invoiceId: inv._id,
        ...r,
      });
    }
  }
  return inv;
}

async function ensureBillWithPayment(businessId, billData, payments = []) {
  let bill = await SupplierBillModel.findOne({
    businessId,
    billNumber: billData.billNumber,
  });
  if (!bill) {
    bill = await SupplierBillModel.create({ businessId, ...billData });
  }
  for (const p of payments) {
    const exists = await SupplierBillPaymentModel.findOne({
      businessId,
      supplierBillId: bill._id,
      reference: p.reference,
    });
    if (!exists) {
      await SupplierBillPaymentModel.create({
        businessId,
        supplierBillId: bill._id,
        ...p,
      });
    }
  }
  return bill;
}

async function seedBusiness(business, actorUser) {
  const businessId = business._id;

  // Configure realistic working capital baseline if still unconfigured (₹0)
  if (!business.openingCashBalance || business.openingCashBalance === 0) {
    business.openingCashBalance = 18500000; // ₹1,85,000.00
    business.balanceAsOfDate = daysOffset(-60);
  }
  if (!business.safetyThreshold || business.safetyThreshold === 5000000) {
    business.safetyThreshold = 12000000; // ₹1,20,000.00 safety threshold
  }
  if (!business.gstin) {
    business.gstin = "27AABFA1234F1Z5";
    business.stateCode = "27";
  }
  if (!business.upiVpa) {
    business.upiVpa = "arthsphere@okicici";
  }
  await business.save();

  const [c1, c2, c3, c4] = await Promise.all([
    ensureCustomer(businessId, {
      name: "Kaveri Retail Pvt Ltd",
      contactPerson: "Ramesh Iyer",
      email: "accounts@kaveriretail.in",
      phone: "9820112233",
      gstin: "27AAACK4421F1Z2",
      billingAddress: "Andheri East, Mumbai 400069",
    }),
    ensureCustomer(businessId, {
      name: "Zenith Agro Traders",
      contactPerson: "Sunita Deshmukh",
      email: "finance@zenithagro.in",
      phone: "9822334455",
      gstin: "29AAACZ8812G1Z9",
      billingAddress: "Yeshwanthpur, Bengaluru 560022",
    }),
    ensureCustomer(businessId, {
      name: "Metro Tech Distributors",
      contactPerson: "Karan Mehta",
      email: "ap@metrotech.in",
      phone: "9811223344",
      gstin: "27AAACM9911H1Z4",
      billingAddress: "Viman Nagar, Pune 411014",
    }),
    ensureCustomer(businessId, {
      name: "Shree Ganesh Enterprises",
      contactPerson: "Prakash Joshi",
      email: "billing@shreeganesh.in",
      phone: "9833445566",
      gstin: "27AAACS3310J1Z7",
      billingAddress: "Thane West 400601",
    }),
  ]);

  const [s1, s2, s3] = await Promise.all([
    ensureSupplier(businessId, {
      name: "Apex Packaging Co",
      contactPerson: "Nitin Shah",
      email: "billing@apexpack.in",
      phone: "9845011223",
      gstin: "27AAACA1122K1Z1",
      address: "Bhiwandi Industrial Hub, Thane",
    }),
    ensureSupplier(businessId, {
      name: "Bharat Logistics LLP",
      contactPerson: "Harish Nair",
      email: "ar@bharatlogistics.in",
      phone: "9845099887",
      gstin: "29AAACB5544L1Z8",
      address: "Peenya Phase II, Bengaluru",
    }),
    ensureSupplier(businessId, {
      name: "CloudCore Infra Pvt Ltd",
      contactPerson: "Aditi Verma",
      email: "invoices@cloudcore.in",
      phone: "9810077665",
      gstin: "27AAACC7788M1Z3",
      address: "Powai, Mumbai 400076",
    }),
  ]);

  // 5 Invoices covering Oct, Nov, Dec + late payment receipts (teaches Empirical-Bayes delay)
  await ensureInvoiceWithReceipt(
    businessId,
    {
      customerId: c1._id,
      invoiceNumber: "INV-2026-101",
      issueDate: daysOffset(-52),
      dueDate: daysOffset(-38),
      lineItems: [
        { description: "Wholesale Spice Consignment - Lot A", quantity: 10, unitPrice: 550000, hsnSac: "0910" },
      ],
      taxAmount: 990000, // 18% GST on ₹55,000 -> ₹9,900
      status: "PAID",
    },
    [
      {
        amount: 6490000, // ₹64,900 paid 12 days late
        paymentDate: daysOffset(-26),
        method: "BANK_TRANSFER",
        reference: "NEFT-KAV-101",
      },
    ]
  );

  await ensureInvoiceWithReceipt(
    businessId,
    {
      customerId: c2._id,
      invoiceNumber: "INV-2026-102",
      issueDate: daysOffset(-40),
      dueDate: daysOffset(-25),
      lineItems: [
        { description: "Organic Grain Supply Batch", quantity: 4, unitPrice: 1000000, hsnSac: "1001" },
      ],
      taxAmount: 720000, // ₹7,200 GST
      status: "PAID",
    },
    [
      {
        amount: 4720000, // ₹47,200 paid 8 days late
        paymentDate: daysOffset(-17),
        method: "UPI",
        reference: "UPI-ZEN-102",
      },
    ]
  );

  await ensureInvoiceWithReceipt(
    businessId,
    {
      customerId: c2._id,
      invoiceNumber: "INV-2026-103",
      issueDate: daysOffset(-28),
      dueDate: daysOffset(-12), // Overdue 12 days -> AR aging + Deficit Driver + UPI QR PDF!
      lineItems: [
        { description: "Cold-Chain Produce Dispatch", quantity: 7, unitPrice: 1000000, hsnSac: "0701" },
      ],
      taxAmount: 1260000, // ₹12,600
      status: "ISSUED",
    },
    []
  );

  await ensureInvoiceWithReceipt(
    businessId,
    {
      customerId: c3._id,
      invoiceNumber: "INV-2026-104",
      issueDate: daysOffset(-14),
      dueDate: daysOffset(5), // Due in 5 days -> partially settled
      lineItems: [
        { description: "Smart POS Terminal Bundle", quantity: 5, unitPrice: 2000000, hsnSac: "8471" },
      ],
      taxAmount: 1800000,
      status: "PARTIALLY_PAID",
    },
    [
      {
        amount: 5000000, // ₹50,000 advance received
        paymentDate: daysOffset(-10),
        method: "BANK_TRANSFER",
        reference: "IMPS-MET-104A",
      },
    ]
  );

  await ensureInvoiceWithReceipt(
    businessId,
    {
      customerId: c4._id,
      invoiceNumber: "INV-2026-105",
      issueDate: daysOffset(-3),
      dueDate: daysOffset(20),
      lineItems: [
        { description: "Annual Retainer & Warehouse Fulfillment", quantity: 1, unitPrice: 5000000, hsnSac: "9967" },
      ],
      taxAmount: 900000,
      status: "ISSUED",
    },
    []
  );

  // 3 Supplier Bills (Paid + Upcoming large payable creating Week-2 cash dip for simulator demo!)
  await ensureBillWithPayment(
    businessId,
    {
      supplierId: s1._id,
      billNumber: "BILL-2026-201",
      issueDate: daysOffset(-35),
      dueDate: daysOffset(-20),
      lineItems: [
        { description: "Corrugated Cartons & Pallet Wrap", quantity: 1, unitPrice: 3000000, hsnSac: "4819" },
      ],
      taxAmount: 540000,
      status: "PAID",
    },
    [
      {
        amount: 3540000,
        paymentDate: daysOffset(-21),
        method: "BANK_TRANSFER",
        reference: "RTGS-APEX-201",
      },
    ]
  );

  await ensureBillWithPayment(
    businessId,
    {
      supplierId: s2._id,
      billNumber: "BILL-2026-202",
      issueDate: daysOffset(-8),
      dueDate: daysOffset(10), // Due in Week 2 -> ₹1,18,000 payable
      lineItems: [
        { description: "Interstate Freight & Fleet Contract", quantity: 1, unitPrice: 10000000, hsnSac: "9965" },
      ],
      taxAmount: 1800000,
      status: "RECEIVED",
    },
    []
  );

  await ensureBillWithPayment(
    businessId,
    {
      supplierId: s3._id,
      billNumber: "BILL-2026-203",
      issueDate: daysOffset(-4),
      dueDate: daysOffset(28),
      lineItems: [
        { description: "ERP Cloud Hosting & Backup Cluster", quantity: 1, unitPrice: 3500000, hsnSac: "9983" },
      ],
      taxAmount: 630000,
      status: "RECEIVED",
    },
    []
  );

  // Operating Expenses (Normal baseline + 1 statistical outlier for ML anomaly alert)
  const expenses = [
    {
      description: "Warehouse Fiber Broadband & Electricity Oct",
      category: "UTILITIES",
      amount: 450000, // ₹4,500
      expenseDate: daysOffset(-48),
      status: "PAID",
      paymentDate: daysOffset(-47),
      paymentMethod: "UPI",
    },
    {
      description: "Warehouse Fiber Broadband & Electricity Nov",
      category: "UTILITIES",
      amount: 480000, // ₹4,800
      expenseDate: daysOffset(-18),
      status: "PAID",
      paymentDate: daysOffset(-17),
      paymentMethod: "UPI",
    },
    {
      description: "Office Internet & Water Utilities Nov",
      category: "UTILITIES",
      amount: 420000, // ₹4,200
      expenseDate: daysOffset(-15),
      status: "PAID",
      paymentDate: daysOffset(-14),
      paymentMethod: "BANK_TRANSFER",
    },
    {
      description: "Depot Monthly Lease Rent Nov",
      category: "RENT",
      amount: 3500000, // ₹35,000
      expenseDate: daysOffset(-22),
      status: "PAID",
      paymentDate: daysOffset(-22),
      paymentMethod: "BANK_TRANSFER",
    },
    {
      description: "Warehouse Staff Payroll Nov",
      category: "PAYROLL",
      amount: 4200000, // ₹42,000
      expenseDate: daysOffset(-10),
      status: "PAID",
      paymentDate: daysOffset(-9),
      paymentMethod: "BANK_TRANSFER",
    },
    {
      description: "Local Courier & Diesel Refill",
      category: "LOGISTICS",
      amount: 460000, // ₹4,600
      expenseDate: daysOffset(-6),
      status: "PAID",
      paymentDate: daysOffset(-6),
      paymentMethod: "CARD",
    },
    {
      description: "Emergency Cold-Storage Compressor Overhaul",
      category: "MAINTENANCE",
      amount: 8800000, // ₹88,000 outlier -> triggers Anomaly Alert!
      expenseDate: daysOffset(-2),
      dueDate: daysOffset(14),
      status: "UNPAID",
    },
  ];

  for (const exp of expenses) {
    const exists = await OperatingExpenseModel.findOne({
      businessId,
      description: exp.description,
    });
    if (!exists) {
      await OperatingExpenseModel.create({ businessId, ...exp });
    }
  }

  // Recurring Rules
  const rules = [
    {
      title: "Monthly Warehouse Lease",
      ruleType: "OPERATING_EXPENSE",
      frequency: "MONTHLY",
      category: "RENT",
      amount: 3500000,
      nextRunDate: daysOffset(16),
      isActive: true,
    },
    {
      title: "Monthly Fiber & Cloud Subscriptions",
      ruleType: "OPERATING_EXPENSE",
      frequency: "MONTHLY",
      category: "UTILITIES",
      amount: 450000,
      nextRunDate: daysOffset(21),
      isActive: true,
    },
  ];

  for (const r of rules) {
    const exists = await RecurringRuleModel.findOne({
      businessId,
      title: r.title,
    });
    if (!exists) {
      await RecurringRuleModel.create({ businessId, ...r });
    }
  }

  // Seed one historical forecast snapshot for closed-loop MAPE accuracy card
  const snapCount = await ForecastSnapshotModel.countDocuments({ businessId });
  if (snapCount === 0) {
    const weeks = Array.from({ length: 13 }, (_, idx) => {
      const ws = daysOffset(-7 + idx * 7);
      const we = daysOffset(-1 + idx * 7);
      return {
        weekNumber: idx + 1,
        weekStart: ws.toISOString().slice(0, 10),
        weekEnd: we.toISOString().slice(0, 10),
        p10ClosingPaise: 14500000 - idx * 150000,
        p50ClosingPaise: 16200000 + idx * 120000,
        p90ClosingPaise: 18500000 + idx * 250000,
      };
    });
    await ForecastSnapshotModel.create({
      businessId,
      asOfDate: daysOffset(-7),
      engine: "python-ml-service",
      safetyThresholdPaise: business.safetyThreshold,
      weeks,
    });
  }

  // Audit Log Entry
  const auditExists = await AuditLogModel.findOne({
    businessId,
    action: "DEMO_DATA_SEEDED",
  });
  if (!auditExists) {
    await AuditLogModel.create({
      businessId,
      actorUserId: actorUser?._id || null,
      actorEmail: actorUser?.email || undefined,
      action: "DEMO_DATA_SEEDED",
      entityType: "Business",
      entityId: String(businessId),
      metadata: {
        customers: 4,
        suppliers: 3,
        invoices: 5,
        supplierBills: 3,
        operatingExpenses: 7,
      },
    });
  }
}

async function main() {
  const uri = process.env.MONGO_URL;
  if (!uri) {
    console.error("MONGO_URL is not configured in Backend/.env.");
    process.exit(1);
  }

  await mongoose.connect(uri);
  try {
    const memberships = await BusinessMembershipModel.find({})
      .populate("businessId")
      .populate("userId");

    if (memberships.length === 0) {
      console.log("No existing user businesses found. Sign up in the Dashboard first, then re-run npm run seed:demo.");
      return;
    }

    const seenBusinesses = new Set();
    let seededCount = 0;

    for (const m of memberships) {
      if (!m.businessId || seenBusinesses.has(String(m.businessId._id))) continue;
      seenBusinesses.add(String(m.businessId._id));
      await seedBusiness(m.businessId, m.userId);
      seededCount++;
      console.log(
        `Seeded demo data for business "${m.businessId.name}" (owner/user: ${
          m.userId?.email || "unknown"
        })`
      );
    }

    console.log(`Completed demo seeding across ${seededCount} business(es).`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("Demo seed failed:", err.message);
  process.exit(1);
});
