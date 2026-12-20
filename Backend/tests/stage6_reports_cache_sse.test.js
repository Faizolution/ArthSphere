const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const http = require("node:http");
const mongoose = require("mongoose");
const ExcelJS = require("exceljs");

process.env.JWT_SECRET = "test_stage6_reports_secret_32_chars_minimum";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.DISABLE_CRON = "true";
process.env.DISABLE_REDIS = "true";
process.env.RAZORPAY_WEBHOOK_SECRET = "test_stage6_razorpay_secret";

const app = require("../index");
const { clearAllMemoryCache, closeRedis } = require("../utils/redisClient");
const { closeQueueResources } = require("../queues/automationQueue");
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

const ISOLATED_DB_NAME = `arthsphere_stage6_rep_${Date.now()}_${Math.floor(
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
  reqPath,
  { method = "GET", token, businessId, body, headers: customHeaders } = {}
) {
  const headers = { "Content-Type": "application/json", ...(customHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (businessId) headers["x-business-id"] = String(businessId);

  const response = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });

  const buf = Buffer.from(await response.arrayBuffer());
  let data = null;
  try {
    data = JSON.parse(buf.toString("utf8"));
  } catch (_) {
    data = buf.toString("utf8");
  }

  return { status: response.status, headers: response.headers, data, rawBuffer: buf };
}

describe("Stage 6: Financial Reports, CSV/XLSX/PDF Exports, Cache-Aside & SSE Events", () => {
  let ownerToken;
  let businessId;
  let customerId;
  let supplierId;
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

    const reg = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Rohan Kulkarni",
        email: "rohan@kulkarnienterprises.in",
        password: "StrongPassword123!",
        businessName: "Kulkarni Enterprises",
      },
    });
    ownerToken = reg.data.token;
    businessId = reg.data.business.id;

    await apiRequest("/api/businesses/current", {
      method: "PATCH",
      token: ownerToken,
      businessId,
      body: {
        gstin: "27AABCK1111F1Z1",
        openingCashBalance: 5000000, // ₹50,000
      },
    });

    const cust = await apiRequest("/api/customers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { name: "Deccan Retail", email: "ap@deccanretail.in" },
    });
    customerId = cust.data.customer._id;

    const sup = await apiRequest("/api/suppliers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { name: "Apex Packaging", email: "ar@apexpack.in" },
    });
    supplierId = sup.data.supplier._id;

    // Invoice 1: subtotal ₹10,000 + GST ₹1,800 = ₹11,800; receive ₹6,000 partial
    const inv1 = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId,
        invoiceNumber: "INV-S6-001",
        issueDate: "2026-11-10T00:00:00.000Z",
        dueDate: "2026-11-25T00:00:00.000Z",
        lineItems: [{ description: "Packaging Order", quantity: 1, unitPrice: 1000000 }],
        taxAmount: 180000,
        status: "ISSUED",
      },
    });
    invoice1Id = inv1.data.invoice._id;

    await apiRequest(`/api/invoices/${invoice1Id}/payments`, {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        amount: 600000,
        paymentDate: "2026-11-15T00:00:00.000Z",
        method: "UPI",
      },
    });

    // Invoice 2 (for webhook SSE test later): ₹5,000 issued in Dec
    const inv2 = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId,
        invoiceNumber: "INV-S6-002",
        issueDate: "2026-12-01T00:00:00.000Z",
        dueDate: "2026-12-20T00:00:00.000Z",
        lineItems: [{ description: "Dispatch Batch", quantity: 1, unitPrice: 500000 }],
        taxAmount: 0,
        status: "ISSUED",
      },
    });
    invoice2Id = inv2.data.invoice._id;

    // Supplier Bill: subtotal ₹4,000 + ITC GST ₹720 = ₹4,720; paid in full
    const billRes = await apiRequest("/api/supplier-bills", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        supplierId,
        billNumber: "BILL-S6-001",
        issueDate: "2026-11-12T00:00:00.000Z",
        dueDate: "2026-11-20T00:00:00.000Z",
        lineItems: [{ description: "Corrugated Boxes", quantity: 1, unitPrice: 400000 }],
        taxAmount: 72000,
        status: "RECEIVED",
      },
    });
    await apiRequest(
      `/api/supplier-bills/${billRes.data.supplierBill._id}/payments`,
      {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          amount: 472000,
          paymentDate: "2026-11-18T00:00:00.000Z",
          method: "BANK_TRANSFER",
        },
      }
    );

    // Operating Expense: ₹1,000 paid
    await apiRequest("/api/operating-expenses", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        description: "Warehouse Electricity Nov",
        category: "UTILITIES",
        amount: 100000,
        expenseDate: "2026-11-14T00:00:00.000Z",
        status: "PAID",
        paymentDate: "2026-11-16T00:00:00.000Z",
        paymentMethod: "UPI",
      },
    });
  });

  after(async () => {
    await closeQueueResources();
    await closeRedis();
    clearAllMemoryCache();
    delete app.locals.invoiceTransactionOptions;
    delete app.locals.supplierBillTransactionOptions;
    delete process.env.DISABLE_CRON;
    delete process.env.DISABLE_RATE_LIMIT;
    delete process.env.DISABLE_REDIS;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
  });

  it("computes exact integer-paise P&L, Direct Cash Flow, and GST Output vs ITC reports", async () => {
    const query = "?from=2026-11-01&to=2026-11-30";

    const [pnlRes, cfRes, gstRes, badRes] = await Promise.all([
      apiRequest(`/api/reports/pnl${query}`, { token: ownerToken, businessId }),
      apiRequest(`/api/reports/cashflow${query}`, { token: ownerToken, businessId }),
      apiRequest(`/api/reports/gst-summary${query}`, { token: ownerToken, businessId }),
      apiRequest("/api/reports/pnl?from=2026-12-10&to=2026-11-01", {
        token: ownerToken,
        businessId,
      }),
    ]);

    assert.equal(pnlRes.status, 200);
    assert.equal(pnlRes.data.billedRevenueNetPaise, 1000000);
    assert.equal(pnlRes.data.supplierCostNetPaise, 400000);
    assert.equal(pnlRes.data.grossProfitPaise, 600000);
    assert.equal(pnlRes.data.operatingExpensesPaise, 100000);
    assert.equal(pnlRes.data.netOperatingProfitPaise, 500000);
    assert.equal(pnlRes.data.profitMarginPct, 50);

    assert.equal(cfRes.status, 200);
    assert.equal(cfRes.data.totalInflowsPaise, 600000);
    assert.equal(cfRes.data.totalSupplierOutflowsPaise, 472000);
    assert.equal(cfRes.data.totalExpenseOutflowsPaise, 100000);
    assert.equal(cfRes.data.netCashFlowPaise, 28000);

    assert.equal(gstRes.status, 200);
    assert.equal(gstRes.data.outputGstPaise, 180000);
    assert.equal(gstRes.data.inputTaxCreditPaise, 72000);
    assert.equal(gstRes.data.netGstPayablePaise, 108000);

    assert.equal(badRes.status, 400);
  });

  it("exports CSV, multi-sheet Excel (.xlsx), and PDF financial reports", async () => {
    const csvRes = await apiRequest(
      "/api/reports/export?type=pnl&format=csv&from=2026-11-01&to=2026-11-30",
      { token: ownerToken, businessId }
    );
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get("content-type").includes("text/csv"));
    assert.ok(csvRes.data.includes("Billed Revenue (Excl. GST)"));
    assert.ok(csvRes.data.includes("10000"));

    const xlsxRes = await apiRequest(
      "/api/reports/export?type=gst&format=xlsx&from=2026-11-01&to=2026-11-30",
      { token: ownerToken, businessId }
    );
    assert.equal(xlsxRes.status, 200);
    assert.ok(
      xlsxRes.headers
        .get("content-type")
        .includes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsxRes.rawBuffer);
    assert.ok(workbook.getWorksheet("Summary"));
    assert.ok(workbook.getWorksheet("Breakdown"));

    const pdfRes = await apiRequest(
      "/api/reports/export?type=aging&format=pdf",
      { token: ownerToken, businessId }
    );
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get("content-type"), "application/pdf");
    assert.equal(pdfRes.rawBuffer.subarray(0, 5).toString("utf8"), "%PDF-");
  });

  it("caches ledger summary & 13-week forecast and invalidates cache on mutation", async () => {
    clearAllMemoryCache();

    const firstLedger = await apiRequest("/api/ledger/summary", {
      token: ownerToken,
      businessId,
    });
    assert.equal(firstLedger.status, 200);
    assert.equal(firstLedger.headers.get("x-cache"), "MISS");
    const cashBefore = firstLedger.data.cashPosition.currentCashBalancePaise;

    const secondLedger = await apiRequest("/api/ledger/summary", {
      token: ownerToken,
      businessId,
    });
    assert.equal(secondLedger.status, 200);
    assert.equal(secondLedger.headers.get("x-cache"), "HIT");

    const prevUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = "http://127.0.0.1:59999";
    try {
      const fc1 = await apiRequest(
        "/api/forecast/13-week?asOfDate=2026-12-08T00:00:00.000Z",
        { token: ownerToken, businessId }
      );
      assert.equal(fc1.headers.get("x-cache"), "MISS");

      const fc2 = await apiRequest(
        "/api/forecast/13-week?asOfDate=2026-12-08T00:00:00.000Z",
        { token: ownerToken, businessId }
      );
      assert.equal(fc2.headers.get("x-cache"), "HIT");
    } finally {
      if (prevUrl === undefined) delete process.env.ML_SERVICE_URL;
      else process.env.ML_SERVICE_URL = prevUrl;
    }

    // Mutate ledger via invoice payment -> cache must invalidate immediately
    await apiRequest(`/api/invoices/${invoice1Id}/payments`, {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        amount: 580000,
        paymentDate: "2026-12-05T00:00:00.000Z",
        method: "UPI",
      },
    });

    const thirdLedger = await apiRequest("/api/ledger/summary", {
      token: ownerToken,
      businessId,
    });
    assert.equal(thirdLedger.status, 200);
    assert.equal(thirdLedger.headers.get("x-cache"), "MISS");
    assert.equal(
      thirdLedger.data.cashPosition.currentCashBalancePaise,
      cashBefore + 580000
    );
  });

  it("streams real-time PAYMENT_RECEIVED SSE events on Razorpay webhook and runs async job queue", async () => {
    const controller = new AbortController();
    const sseResp = await fetch(`${baseUrl}/api/events/stream`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        "x-business-id": String(businessId),
      },
      signal: controller.signal,
    });
    assert.equal(sseResp.status, 200);
    assert.ok(sseResp.headers.get("content-type").includes("text/event-stream"));

    const reader = sseResp.body.getReader();
    const decoder = new TextDecoder();
    let collected = "";

    // Wait for initial CONNECTED event
    while (!collected.includes("event: CONNECTED")) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
    }

    // Trigger Razorpay signed webhook capture on invoice2Id
    const webhookBody = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_s6_sse_001",
            amount: 500000,
            method: "upi",
            created_at: 1796712000,
            notes: { businessId, invoiceId: invoice2Id },
          },
        },
      },
    };
    const raw = JSON.stringify(webhookBody);
    const sig = crypto
      .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(raw)
      .digest("hex");

    const whRes = await apiRequest("/api/webhooks/razorpay", {
      method: "POST",
      headers: { "x-razorpay-signature": sig },
      body: raw,
    });
    assert.equal(whRes.status, 201);

    // Read until SSE delivers PAYMENT_RECEIVED
    while (!collected.includes("event: PAYMENT_RECEIVED")) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
    }
    controller.abort();
    assert.ok(collected.includes(invoice2Id));

    // Async reminder job queue test
    const jobRes = await apiRequest("/api/automation/jobs/reminders", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { recipientOverrideEmail: "finance@kulkarnienterprises.in" },
    });
    assert.equal(jobRes.status, 202);
    const jobId = jobRes.data.job.jobId;

    let finalJob = null;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 40));
      const statusRes = await apiRequest(`/api/automation/jobs/${jobId}`, {
        token: ownerToken,
        businessId,
      });
      if (statusRes.data?.job?.status === "completed") {
        finalJob = statusRes.data.job;
        break;
      }
    }
    assert.ok(finalJob, "Expected queued job to reach completed state");
    assert.equal(finalJob.queueMode, "in-memory");

    const health = await apiRequest("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.cache.mode, "memory-fallback");
  });
});
