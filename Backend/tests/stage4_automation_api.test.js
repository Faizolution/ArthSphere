const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const http = require("node:http");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "test_stage4_automation_secret_32_chars_minimum";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.DISABLE_CRON = "true";
process.env.RAZORPAY_WEBHOOK_SECRET = "test_razorpay_hmac_secret_123";

const app = require("../index");
const { buildUpiPaymentUri } = require("../services/invoicePdfService");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { RecurringRuleModel } = require("../model/RecurringRuleModel");

const ISOLATED_DB_NAME = `arthsphere_stage4_auto_${Date.now()}_${Math.floor(
  Math.random() * 10000
)}`;
const LOCAL_MONGO_URI = `mongodb://127.0.0.1:27017/${ISOLATED_DB_NAME}`;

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
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });

  const buf = Buffer.from(await response.arrayBuffer());
  let data = null;
  try {
    data = JSON.parse(buf.toString("utf8"));
  } catch (_) {
    data = buf;
  }

  return { status: response.status, headers: response.headers, data, rawBuffer: buf };
}

describe("Stage 4: PDF/UPI QR, Razorpay Webhook, Recurring Rules, Reminders & CSV Reconciliation", () => {
  let ownerToken;
  let businessId;
  let customerId;
  let invoice1Id;
  let invoice2Id;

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
      OperatingExpenseModel.init(),
      RecurringRuleModel.init(),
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

    const reg = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Ananya Rao",
        email: "ananya@raotraders.in",
        password: "StrongPassword123!",
        businessName: "Rao Traders",
      },
    });
    ownerToken = reg.data.token;
    businessId = reg.data.business.id;

    await apiRequest("/api/businesses/current", {
      method: "PATCH",
      token: ownerToken,
      businessId,
      body: {
        gstin: "27AAPFU0939F1ZV",
        upiVpa: "raotraders@okicici",
        openingCashBalance: 2000000, // ₹20,000 (below default ₹50,000 threshold -> cash alert)
      },
    });

    const cust = await apiRequest("/api/customers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        name: "Kaveri Distributors",
        email: "ap@kaveri.in",
        gstin: "27AAACK1111F1Z5",
      },
    });
    customerId = cust.data.customer._id;

    const inv1 = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId,
        invoiceNumber: "INV-S4-001",
        issueDate: "2026-10-01T00:00:00.000Z",
        dueDate: "2026-10-15T00:00:00.000Z", // overdue
        lineItems: [{ description: "Spices Lot", quantity: 2, unitPrice: 500000, hsnSac: "0910" }],
        taxAmount: 180000,
        status: "ISSUED",
      },
    });
    invoice1Id = inv1.data.invoice._id;

    const inv2 = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId,
        invoiceNumber: "INV-S4-002",
        issueDate: "2026-12-01T00:00:00.000Z",
        dueDate: "2026-12-10T00:00:00.000Z",
        lineItems: [{ description: "Grains Lot", quantity: 1, unitPrice: 1500000 }],
        taxAmount: 0,
        status: "ISSUED",
      },
    });
    invoice2Id = inv2.data.invoice._id;
  });

  after(async () => {
    delete app.locals.invoiceTransactionOptions;
    delete app.locals.supplierBillTransactionOptions;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    delete process.env.DISABLE_CRON;
    delete process.env.DISABLE_RATE_LIMIT;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
  });

  describe("1. GST PDF Invoice + Embedded NPCI UPI QR", () => {
    it("should build valid NPCI UPI URI and stream a valid PDF buffer", async () => {
      const uri = buildUpiPaymentUri({
        upiVpa: "raotraders@okicici",
        businessName: "Rao Traders",
        outstandingPaise: 1180000,
        currency: "INR",
        invoiceNumber: "INV-S4-001",
      });
      assert.ok(uri.startsWith("upi://pay?"));
      assert.ok(uri.includes("pa=raotraders%40okicici"));
      assert.ok(uri.includes("am=11800.00"));

      const pdfRes = await apiRequest(`/api/invoices/${invoice1Id}/pdf`, {
        token: ownerToken,
        businessId,
      });
      assert.equal(pdfRes.status, 200);
      assert.equal(pdfRes.headers.get("content-type"), "application/pdf");
      assert.equal(pdfRes.rawBuffer.subarray(0, 5).toString("ascii"), "%PDF-");
    });
  });

  describe("2. Razorpay Signed Webhook Auto-Settlement", () => {
    it("should reject invalid HMAC signature and idempotently settle invoice on valid signature", async () => {
      const payloadObj = {
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: "pay_RZP_998877",
              amount: 500000, // ₹5,000.00 partial payment on INV-S4-001
              method: "upi",
              created_at: 1796700000,
              acquirer_data: { upi_transaction_id: "UPI-REF-7788" },
              notes: {
                businessId,
                invoiceId: invoice1Id,
              },
            },
          },
        },
      };
      const rawBody = JSON.stringify(payloadObj);

      const badRes = await apiRequest("/api/webhooks/razorpay", {
        method: "POST",
        body: rawBody,
        headers: { "x-razorpay-signature": "invalid_hex_sig" },
      });
      assert.equal(badRes.status, 401);
      assert.equal(badRes.data.error.code, "INVALID_WEBHOOK_SIGNATURE");

      const validSig = crypto
        .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
        .update(rawBody)
        .digest("hex");

      const firstHit = await apiRequest("/api/webhooks/razorpay", {
        method: "POST",
        body: rawBody,
        headers: { "x-razorpay-signature": validSig },
      });
      assert.equal(firstHit.status, 201);
      assert.equal(firstHit.data.isIdempotentReplay, false);
      assert.equal(firstHit.data.outstandingAmountPaise, 1180000 - 500000);

      // Replay exact same Razorpay webhook -> must not double-credit
      const replayHit = await apiRequest("/api/webhooks/razorpay", {
        method: "POST",
        body: rawBody,
        headers: { "x-razorpay-signature": validSig },
      });
      assert.equal(replayHit.status, 200);
      assert.equal(replayHit.data.isIdempotentReplay, true);
      assert.equal(replayHit.data.outstandingAmountPaise, 1180000 - 500000);
    });
  });

  describe("3. Recurring Rules Execution & Payment Reminders", () => {
    it("should create and run due recurring expense & draft invoice rules and dispatch overdue reminders", async () => {
      const expRule = await apiRequest("/api/automation/recurring-rules", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          ruleType: "OPERATING_EXPENSE",
          title: "Monthly Godown Rent",
          frequency: "MONTHLY",
          category: "RENT",
          amount: 1200000,
          nextRunDate: "2026-12-01T00:00:00.000Z",
        },
      });
      assert.equal(expRule.status, 201);

      const invRule = await apiRequest("/api/automation/recurring-rules", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          ruleType: "DRAFT_INVOICE",
          title: "Monthly Supply Retainer",
          frequency: "MONTHLY",
          customerId,
          lineItems: [{ description: "Monthly Supply", quantity: 1, unitPrice: 300000 }],
          taxAmount: 54000,
          nextRunDate: "2026-12-01T00:00:00.000Z",
        },
      });
      assert.equal(invRule.status, 201);

      const runRes = await apiRequest("/api/automation/recurring-rules/run", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { asOfDate: "2026-12-08T00:00:00.000Z" },
      });
      assert.equal(runRes.status, 200);
      assert.equal(runRes.data.processedCount, 2);

      // Running again immediately should process 0 because nextRunDate advanced to Jan 2027
      const runAgain = await apiRequest("/api/automation/recurring-rules/run", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { asOfDate: "2026-12-08T00:00:00.000Z" },
      });
      assert.equal(runAgain.status, 200);
      assert.equal(runAgain.data.processedCount, 0);

      // Dispatch overdue & upcoming reminders + safety-threshold check
      const remRes = await apiRequest("/api/automation/reminders/dispatch", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {},
      });
      assert.equal(remRes.status, 200);
      assert.ok(remRes.data.remindersSent >= 1);
      assert.equal(remRes.data.cashAlertTriggered, true);
    });
  });

  describe("4. CSV Bank Statement Auto-Reconciliation", () => {
    it("should parse CSV, score exact/reference matches, and commit idempotently", async () => {
      const csvText = [
        "date,description,reference,credit,debit",
        "2026-12-05,NEFT Kaveri INV-S4-002,UTR-CSV-202,15000.00,0",
        "2026-12-06,Godown Rent Transfer,NEFT-RENT-12,0,12000.00",
      ].join("\n");

      const previewRes = await apiRequest("/api/reconciliation/preview", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { csvText },
      });
      assert.equal(previewRes.status, 200);
      assert.equal(previewRes.data.rowCount, 2);
      assert.equal(previewRes.data.matchedCount, 2);

      const row0 = previewRes.data.proposals[0];
      assert.equal(row0.suggestedMatch.entityType, "Invoice");
      assert.equal(row0.suggestedMatch.entityId, invoice2Id);
      assert.ok(row0.suggestedMatch.score >= 90);

      const row1 = previewRes.data.proposals[1];
      assert.equal(row1.suggestedMatch.entityType, "OperatingExpense");

      const matches = previewRes.data.proposals.map((p) => ({
        rowIndex: p.rowIndex,
        entityType: p.suggestedMatch.entityType,
        entityId: p.suggestedMatch.entityId,
        amountPaise: p.amountPaise,
        date: p.date,
        reference: p.reference,
      }));

      const commit1 = await apiRequest("/api/reconciliation/commit", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { batchId: previewRes.data.batchId, matches },
      });
      assert.equal(commit1.status, 200);
      assert.equal(commit1.data.committedCount, 2);

      // Re-committing invoice row with same batchId replays idempotently
      const commitReplay = await apiRequest("/api/reconciliation/commit", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { batchId: previewRes.data.batchId, matches: [matches[0]] },
      });
      assert.equal(commitReplay.status, 200);
      assert.equal(commitReplay.data.replayedCount, 1);
      assert.equal(commitReplay.data.committedCount, 0);
    });
  });
});
