const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "test_stage2_ledger_api_secret_32_chars_minimum";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";

const app = require("../index");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");

const ISOLATED_DB_NAME = `arthsphere_stage2_ledger_${Date.now()}_${Math.floor(
  Math.random() * 10000
)}`;
const LOCAL_MONGO_URI = `mongodb://127.0.0.1:27017/${ISOLATED_DB_NAME}`;

function daysFromToday(offsetDays) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString();
}

let server;
let baseUrl;

function createTestSessionAdapter() {
  return {
    started: false,
    committed: false,
    aborted: false,
    session: null,
    async startTransaction() {
      this.started = true;
    },
    async commitTransaction() {
      this.committed = true;
    },
    async abortTransaction() {
      this.aborted = true;
    },
  };
}

async function apiRequest(
  path,
  { method = "GET", token, businessId, body, headers: customHeaders } = {}
) {
  const headers = { "Content-Type": "application/json", ...(customHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (businessId) headers["x-business-id"] = String(businessId);

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (_) {
    data = text;
  }

  return { status: response.status, headers: response.headers, data };
}

describe("Stage 2: Supplier Bills, Operating Expenses, Business Settings, Ledger Summary & OpenAPI", () => {
  let ownerToken;
  let memberToken;
  let businessId;
  let customerId;
  let supplierId;

  before(async () => {
    await mongoose.connect(LOCAL_MONGO_URI);
    await Promise.all([
      UserModel.init(),
      BusinessModel.init(),
      BusinessMembershipModel.init(),
      CustomerModel.init(),
      SupplierModel.init(),
      InvoiceModel.init(),
      PaymentReceiptModel.init(),
      SupplierBillModel.init(),
      SupplierBillPaymentModel.init(),
      OperatingExpenseModel.init(),
    ]);

    app.locals.invoiceTransactionOptions = {
      sessionAdapter: createTestSessionAdapter(),
    };
    app.locals.supplierBillTransactionOptions = {
      sessionAdapter: createTestSessionAdapter(),
    };

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const regOwner = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Vikram Desai",
        email: "vikram@desaiwholesalers.in",
        password: "StrongPassword123!",
        businessName: "Desai Wholesalers",
      },
    });
    assert.equal(regOwner.status, 201);
    ownerToken = regOwner.data.token;
    businessId = regOwner.data.business.id;

    const regMember = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Riya Staff",
        email: "riya@desaiwholesalers.in",
        password: "StrongPassword123!",
        businessName: "Riya Temp",
      },
    });
    assert.equal(regMember.status, 201);
    memberToken = regMember.data.token;

    const inviteRes = await apiRequest("/api/businesses/members/invite", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { email: "riya@desaiwholesalers.in", role: "MEMBER" },
    });
    assert.equal(inviteRes.status, 201);

    const custRes = await apiRequest("/api/customers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { name: "Bharat Retail Mart", gstin: "27AAPFU0939F1ZV" },
    });
    assert.equal(custRes.status, 201);
    customerId = custRes.data.customer._id;

    const supRes = await apiRequest("/api/suppliers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { name: "Surat Mill Fabrics", gstin: "24AAPFU0939F1Z1" },
    });
    assert.equal(supRes.status, 201);
    supplierId = supRes.data.supplier._id;
  });

  after(async () => {
    delete app.locals.invoiceTransactionOptions;
    delete app.locals.supplierBillTransactionOptions;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
    delete process.env.DISABLE_RATE_LIMIT;
  });

  describe("1. Business Settings, Multi-Org Creation & Legacy Conversion", () => {
    it("should update openingCashBalance, safetyThreshold, and auto-derive stateCode from GSTIN", async () => {
      const memberDeny = await apiRequest("/api/businesses/current", {
        method: "PATCH",
        token: memberToken,
        businessId,
        body: { openingCashBalance: 100000 },
      });
      assert.equal(memberDeny.status, 403);

      const patchRes = await apiRequest("/api/businesses/current", {
        method: "PATCH",
        token: ownerToken,
        businessId,
        body: {
          openingCashBalance: 10000000, // ₹1,00,000.00
          safetyThreshold: 4000000, // ₹40,000.00
          gstin: "27AAPFU0939F1ZV",
        },
      });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.data.business.openingCashBalance, 10000000);
      assert.equal(patchRes.data.business.safetyThreshold, 4000000);
      assert.equal(patchRes.data.business.stateCode, "27");
    });

    it("should create a second business and enforce explicit legacy paise conversion before ledger summary", async () => {
      const createBiz = await apiRequest("/api/businesses", {
        method: "POST",
        token: ownerToken,
        body: { name: "Desai Logistics Unit", openingCashBalance: 500000 },
      });
      assert.equal(createBiz.status, 201);

      const listBiz = await apiRequest("/api/businesses", {
        token: ownerToken,
      });
      assert.equal(listBiz.status, 200);
      assert.ok(listBiz.data.items.length >= 2);

      const legacyBiz = await BusinessModel.create({
        name: "Legacy Major Biz",
        monetaryUnit: "MAJOR_LEGACY",
        openingCashBalance: 25000,
        safetyThreshold: 10000,
      });
      const ownerDoc = await UserModel.findOne({
        email: "vikram@desaiwholesalers.in",
      });
      await BusinessMembershipModel.create({
        userId: ownerDoc._id,
        businessId: legacyBiz._id,
        role: "OWNER",
      });

      const blockedSummary = await apiRequest("/api/ledger/summary", {
        token: ownerToken,
        businessId: legacyBiz._id,
      });
      assert.equal(blockedSummary.status, 409);
      assert.equal(
        blockedSummary.data.error.code,
        "LEGACY_MONETARY_UNIT_CONVERSION_REQUIRED"
      );

      const convertRes = await apiRequest(
        "/api/businesses/current/convert-to-paise",
        {
          method: "POST",
          token: ownerToken,
          businessId: legacyBiz._id,
        }
      );
      assert.equal(convertRes.status, 200);
      assert.equal(convertRes.data.converted, true);
      assert.equal(convertRes.data.business.openingCashBalance, 2500000);

      const okSummary = await apiRequest("/api/ledger/summary", {
        token: ownerToken,
        businessId: legacyBiz._id,
      });
      assert.equal(okSummary.status, 200);
      assert.equal(okSummary.data.cashPosition.openingCashBalancePaise, 2500000);
    });
  });

  describe("2. Supplier Bills Lifecycle, Aggregation KPIs & Idempotent Payments", () => {
    let bill1Id;
    let bill2Id;

    it("should create, edit DRAFT, receive, list with DB KPIs, and support idempotent partial/full payments", async () => {
      const draftRes = await apiRequest("/api/supplier-bills", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          supplierId,
          billNumber: "SB-2026-001",
          issueDate: daysFromToday(-65),
          dueDate: daysFromToday(-45), // 45 days overdue -> overdue31To60 bucket
          lineItems: [
            {
              description: "Cotton Fabric Rolls",
              quantity: 10,
              unitPrice: 200000,
              hsnSac: "5208",
              gstRateBps: 500,
            },
          ],
          taxAmount: 100000, // ₹1,000.00 GST ITC
          status: "DRAFT",
        },
      });
      assert.equal(draftRes.status, 201);
      assert.equal(draftRes.data.supplierBill.totalAmountPaise, 2100000);
      bill1Id = draftRes.data.supplierBill._id;

      const patchDraft = await apiRequest(`/api/supplier-bills/${bill1Id}`, {
        method: "PATCH",
        token: ownerToken,
        businessId,
        body: {
          lineItems: [
            { description: "Cotton Fabric Rolls", quantity: 10, unitPrice: 250000 },
          ],
          taxAmount: 125000,
        },
      });
      assert.equal(patchDraft.status, 200);
      assert.equal(patchDraft.data.supplierBill.totalAmountPaise, 2625000);

      const receiveRes = await apiRequest(
        `/api/supplier-bills/${bill1Id}/receive`,
        {
          method: "POST",
          token: ownerToken,
          businessId,
        }
      );
      assert.equal(receiveRes.status, 200);
      assert.equal(receiveRes.data.supplierBill.status, "RECEIVED");

      // Record partial payment with idempotency key
      const pay1 = await apiRequest(`/api/supplier-bills/${bill1Id}/payments`, {
        method: "POST",
        token: ownerToken,
        businessId,
        headers: { "Idempotency-Key": "bill-pay-idem-001" },
        body: {
          amount: 1000000,
          paymentDate: daysFromToday(-40),
          method: "UPI",
          reference: "UPI-SB-1001",
        },
      });
      assert.equal(pay1.status, 201);
      assert.equal(pay1.data.supplierBill.status, "PARTIALLY_PAID");
      assert.equal(pay1.data.outstandingAmountPaise, 1625000);

      // Idempotent replay
      const replay = await apiRequest(
        `/api/supplier-bills/${bill1Id}/payments`,
        {
          method: "POST",
          token: ownerToken,
          businessId,
          headers: { "Idempotency-Key": "bill-pay-idem-001" },
          body: { amount: 1000000 },
        }
      );
      assert.equal(replay.status, 200);
      assert.equal(replay.data.outstandingAmountPaise, 1625000);

      // Cancel blocked once paid partially
      const cancelBlocked = await apiRequest(
        `/api/supplier-bills/${bill1Id}/cancel`,
        {
          method: "POST",
          token: ownerToken,
          businessId,
        }
      );
      assert.equal(cancelBlocked.status, 400);
      assert.equal(
        cancelBlocked.data.error.code,
        "CANNOT_CANCEL_PAID_OR_PARTIAL_BILL"
      );

      // Create second bill (future due date) and a cancelled bill
      const bill2Res = await apiRequest("/api/supplier-bills", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          supplierId,
          billNumber: "SB-2026-002",
          issueDate: daysFromToday(-7),
          dueDate: daysFromToday(20), // future due date -> current bucket
          lineItems: [{ description: "Packaging", quantity: 1, unitPrice: 500000 }],
          taxAmount: 90000,
          status: "RECEIVED",
        },
      });
      assert.equal(bill2Res.status, 201);
      bill2Id = bill2Res.data.supplierBill._id;

      // Cross-bill idempotency conflict
      const conflictPay = await apiRequest(
        `/api/supplier-bills/${bill2Id}/payments`,
        {
          method: "POST",
          token: ownerToken,
          businessId,
          headers: { "Idempotency-Key": "bill-pay-idem-001" },
          body: { amount: 100000 },
        }
      );
      assert.equal(conflictPay.status, 409);
      assert.equal(conflictPay.data.error.code, "IDEMPOTENCY_KEY_CONFLICT");

      const listRes = await apiRequest("/api/supplier-bills?status=OVERDUE", {
        token: ownerToken,
        businessId,
      });
      assert.equal(listRes.status, 200);
      assert.equal(listRes.data.items.length, 1);
      assert.equal(listRes.data.items[0].billNumber, "SB-2026-001");
      assert.equal(listRes.data.summary.totalPaidPaise, 1000000);
      assert.equal(listRes.data.summary.totalOutstandingPaise, 1625000 + 590000);
    });
  });

  describe("3. Operating Expenses Lifecycle & Invariant Guards", () => {
    it("should manage UNPAID -> PAID expenses, reject supplierBillId linking, and aggregate by category", async () => {
      const rejectLink = await apiRequest("/api/operating-expenses", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          description: "Duplicate supplier bill attempt",
          category: "LOGISTICS",
          amount: 100000,
          expenseDate: "2026-11-01T00:00:00.000Z",
          supplierBillId: "67098e21901a1829c91b5821",
        },
      });
      assert.equal(rejectLink.status, 400);
      assert.equal(rejectLink.data.error.code, "UNEXPECTED_FIELD");

      const unpaidExp = await apiRequest("/api/operating-expenses", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          description: "Warehouse Rent Dec",
          category: "RENT",
          amount: 1500000,
          expenseDate: daysFromToday(-7),
          dueDate: daysFromToday(12),
          status: "UNPAID",
        },
      });
      assert.equal(unpaidExp.status, 201);

      const paidExp = await apiRequest("/api/operating-expenses", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          description: "Electricity Bill Nov",
          category: "UTILITIES",
          amount: 400000,
          expenseDate: "2026-11-10T00:00:00.000Z",
          status: "UNPAID",
        },
      });
      assert.equal(paidExp.status, 201);

      const markPaid = await apiRequest(
        `/api/operating-expenses/${paidExp.data.expense._id}/pay`,
        {
          method: "POST",
          token: ownerToken,
          businessId,
          body: {
            paymentDate: "2026-11-12T00:00:00.000Z",
            paymentMethod: "BANK_TRANSFER",
          },
        }
      );
      assert.equal(markPaid.status, 200);
      assert.equal(markPaid.data.expense.status, "PAID");

      const cancelPaidDeny = await apiRequest(
        `/api/operating-expenses/${paidExp.data.expense._id}/cancel`,
        {
          method: "POST",
          token: ownerToken,
          businessId,
        }
      );
      assert.equal(cancelPaidDeny.status, 400);
      assert.equal(cancelPaidDeny.data.error.code, "CANNOT_CANCEL_PAID_EXPENSE");

      const listExp = await apiRequest("/api/operating-expenses", {
        token: ownerToken,
        businessId,
      });
      assert.equal(listExp.status, 200);
      assert.equal(listExp.data.summary.totalPaidPaise, 400000);
      assert.equal(listExp.data.summary.totalUnpaidPaise, 1500000);
      assert.ok(listExp.data.summary.byCategory.length >= 2);
    });
  });

  describe("4. Authoritative Ledger Summary & OpenAPI Docs", () => {
    it("should compute exact integer-paise cash balance, AR/AP aging, and GST summary", async () => {
      // Create & pay part of an invoice (over 35 days overdue -> 31-60 bucket)
      const inv1 = await apiRequest("/api/invoices", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          customerId,
          invoiceNumber: "INV-2026-101",
          issueDate: daysFromToday(-65),
          dueDate: daysFromToday(-49), // 49 days overdue -> overdue31To60 bucket
          lineItems: [{ description: "Bulk Goods", quantity: 10, unitPrice: 500000 }],
          taxAmount: 900000, // ₹9,000.00 output GST
          status: "ISSUED",
        },
      });
      assert.equal(inv1.status, 201);

      const payInv = await apiRequest(
        `/api/invoices/${inv1.data.invoice._id}/payments`,
        {
          method: "POST",
          token: ownerToken,
          businessId,
          body: {
            amount: 2000000, // ₹20,000 received out of ₹59,000
            paymentDate: daysFromToday(-44),
            method: "BANK_TRANSFER",
          },
        }
      );
      assert.equal(payInv.status, 201);

      // Draft invoice should be ignored by ledger & GST
      const draftInv = await apiRequest("/api/invoices", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          customerId,
          invoiceNumber: "INV-2026-DRAFT",
          issueDate: daysFromToday(-7),
          dueDate: daysFromToday(7),
          lineItems: [{ description: "Draft", quantity: 1, unitPrice: 999900 }],
          taxAmount: 180000,
          status: "DRAFT",
        },
      });
      assert.equal(draftInv.status, 201);

      const summaryRes = await apiRequest("/api/ledger/summary", {
        token: ownerToken,
        businessId,
      });
      assert.equal(summaryRes.status, 200);

      const s = summaryRes.data;
      // Opening 10,000,000 + Receipt 2,000,000 - BillPay 1,000,000 - PaidExpense 400,000 = 10,600,000
      assert.equal(s.cashPosition.openingCashBalancePaise, 10000000);
      assert.equal(s.cashPosition.cashInflowsPaise, 2000000);
      assert.equal(s.cashPosition.supplierOutflowsPaise, 1000000);
      assert.equal(s.cashPosition.paidExpensesPaise, 400000);
      assert.equal(s.cashPosition.currentCashBalancePaise, 10600000);
      assert.equal(s.cashPosition.isBelowSafetyThreshold, false);

      // AR: 5,900,000 - 2,000,000 = 3,900,000 (in overdue31To60 bucket)
      assert.equal(s.accountsReceivable.outstandingPaise, 3900000);
      assert.equal(s.accountsReceivable.agingBuckets.overdue31To60Paise, 3900000);

      // AP: Bill1 remaining 1,625,000 (31-60 overdue) + Bill2 590,000 (current) = 2,215,000 + UnpaidExp 1,500,000 = 3,715,000
      assert.equal(s.accountsPayable.billsOutstandingPaise, 2215000);
      assert.equal(s.accountsPayable.unpaidExpensesPaise, 1500000);
      assert.equal(s.accountsPayable.totalPayablesPaise, 3715000);
      assert.equal(s.accountsPayable.agingBuckets.currentPaise, 590000);
      assert.equal(s.accountsPayable.agingBuckets.overdue31To60Paise, 1625000);

      // GST: Output 900,000 (draft excluded) - ITC (125,000 + 90,000 = 215,000) = 685,000
      assert.equal(s.gstSummary.outputGstPaise, 900000);
      assert.equal(s.gstSummary.inputTaxCreditPaise, 215000);
      assert.equal(s.gstSummary.netGstPayablePaise, 685000);
    });

    it("should serve OpenAPI spec JSON at /api/docs.json and Swagger UI at /api/docs/", async () => {
      const jsonRes = await apiRequest("/api/docs.json");
      assert.equal(jsonRes.status, 200);
      assert.equal(jsonRes.data.openapi, "3.0.3");
      assert.ok(jsonRes.data.paths["/api/ledger/summary"]);

      const uiRes = await apiRequest("/api/docs/");
      assert.equal(uiRes.status, 200);
      assert.ok(String(uiRes.data).includes("Swagger UI"));
    });
  });
});
