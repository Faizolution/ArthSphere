const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "test_payment_link_ifsc_secret_32_chars";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.DISABLE_CRON = "true";
process.env.DISABLE_REDIS = "true";

const app = require("../index");
const { closeQueueResources } = require("../queues/automationQueue");
const { closeRedis, clearAllMemoryCache } = require("../utils/redisClient");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { InvoiceModel } = require("../model/InvoiceModel");

const ISOLATED_DB_NAME = `arthsphere_plink_ifsc_${Date.now()}_${Math.floor(
  Math.random() * 10000
)}`;
const LOCAL_MONGO_URI = `mongodb://127.0.0.1:27017/${ISOLATED_DB_NAME}`;

let server;
let baseUrl;

async function apiRequest(reqPath, { method = "GET", token, businessId, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (businessId) headers["x-business-id"] = String(businessId);

  const response = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

describe("Razorpay Payment Links & Public IFSC Lookup API", () => {
  let ownerToken;
  let businessId;
  let draftInvoiceId;
  let issuedInvoiceId;

  before(async () => {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    await mongoose.connect(LOCAL_MONGO_URI);
    await Promise.all([
      UserModel.init(),
      BusinessModel.init(),
      BusinessMembershipModel.init(),
      CustomerModel.init(),
      InvoiceModel.init(),
    ]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const reg = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Neha Kulkarni",
        email: "neha@kulkarnitrade.in",
        password: "StrongPassword123!",
        businessName: "Kulkarni Trade Co",
      },
    });
    ownerToken = reg.data.token;
    businessId = reg.data.business.id;

    const cust = await apiRequest("/api/customers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        name: "Bajaj Retail",
        email: "ap@bajajretail.in",
        phone: "9820012345",
      },
    });

    const draftRes = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId: cust.data.customer._id,
        invoiceNumber: "INV-PL-DRAFT",
        issueDate: "2026-12-01T00:00:00.000Z",
        dueDate: "2026-12-20T00:00:00.000Z",
        lineItems: [{ description: "Draft Item", quantity: 1, unitPrice: 500000 }],
        status: "DRAFT",
      },
    });
    draftInvoiceId = draftRes.data.invoice._id;

    const issuedRes = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId: cust.data.customer._id,
        invoiceNumber: "INV-PL-200",
        issueDate: "2026-12-02T00:00:00.000Z",
        dueDate: "2026-12-22T00:00:00.000Z",
        lineItems: [{ description: "Solar Inverter", quantity: 1, unitPrice: 1500000 }],
        taxAmount: 270000,
        status: "ISSUED",
      },
    });
    issuedInvoiceId = issuedRes.data.invoice._id;
  });

  after(async () => {
    await closeQueueResources();
    await closeRedis();
    clearAllMemoryCache();
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.DISABLE_CRON;
    delete process.env.DISABLE_RATE_LIMIT;
    delete process.env.DISABLE_REDIS;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
  });

  it("rejects payment link on DRAFT invoice and creates deterministic sandbox link on ISSUED invoice", async () => {
    const bad = await apiRequest(`/api/invoices/${draftInvoiceId}/payment-link`, {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {},
    });
    assert.equal(bad.status, 400);

    const ok = await apiRequest(`/api/invoices/${issuedInvoiceId}/payment-link`, {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {},
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.mode, "sandbox-simulated");
    assert.equal(ok.data.outstandingAmountPaise, 1770000);
    assert.ok(ok.data.paymentLinkUrl.startsWith("https://rzp.io/i/arthsphere-"));

    const invCheck = await InvoiceModel.findById(issuedInvoiceId).lean();
    assert.equal(invCheck.paymentLinkUrl, ok.data.paymentLinkUrl);
  });

  it("calls live Razorpay Payment Links API with Basic Auth and invoice notes when keys are configured", async () => {
    const originalFetch = global.fetch;
    let capturedRazorpayCall = null;

    global.fetch = async (url, init) => {
      if (String(url) === "https://api.razorpay.com/v1/payment_links") {
        capturedRazorpayCall = {
          url: String(url),
          headers: init.headers,
          body: JSON.parse(init.body),
        };
        return new Response(
          JSON.stringify({
            id: "plink_test_live_999",
            short_url: "https://rzp.io/i/live999",
            status: "created",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return originalFetch(url, init);
    };

    process.env.RAZORPAY_KEY_ID = "rzp_test_key123";
    process.env.RAZORPAY_KEY_SECRET = "rzp_test_sec456";

    try {
      const res = await apiRequest(`/api/invoices/${issuedInvoiceId}/payment-link`, {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {},
      });
      assert.equal(res.status, 201);
      assert.equal(res.data.mode, "razorpay-live");
      assert.equal(res.data.paymentLinkId, "plink_test_live_999");
      assert.equal(res.data.paymentLinkUrl, "https://rzp.io/i/live999");
      assert.ok(capturedRazorpayCall);
      assert.ok(capturedRazorpayCall.headers.Authorization.startsWith("Basic "));
      assert.equal(capturedRazorpayCall.body.amount, 1770000);
      assert.equal(capturedRazorpayCall.body.notes.invoiceId, issuedInvoiceId);
      assert.equal(capturedRazorpayCall.body.notes.businessId, businessId);
    } finally {
      global.fetch = originalFetch;
      delete process.env.RAZORPAY_KEY_ID;
      delete process.env.RAZORPAY_KEY_SECRET;
    }
  });

  it("validates IFSC format, fetches bank metadata from ifsc.razorpay.com, and caches 24h", async () => {
    clearAllMemoryCache();
    const badIfsc = await apiRequest("/api/open-banking/ifsc/INVALID", {
      token: ownerToken,
      businessId,
    });
    assert.equal(badIfsc.status, 400);

    const originalFetch = global.fetch;
    let externalFetchCount = 0;

    global.fetch = async (url, init) => {
      if (String(url) === "https://ifsc.razorpay.com/SBIN0000691") {
        externalFetchCount++;
        return new Response(
          JSON.stringify({
            IFSC: "SBIN0000691",
            BANK: "State Bank of India",
            BRANCH: "NEW DELHI MAIN BRANCH",
            CITY: "NEW DELHI",
            STATE: "DELHI",
            UPI: true,
            NEFT: true,
            RTGS: true,
            IMPS: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (String(url) === "https://ifsc.razorpay.com/XXXX0000000") {
        return new Response("Not Found", { status: 404 });
      }
      return originalFetch(url, init);
    };

    try {
      const first = await apiRequest("/api/open-banking/ifsc/sbin0000691", {
        token: ownerToken,
        businessId,
      });
      assert.equal(first.status, 200);
      assert.equal(first.data.bank, "State Bank of India");
      assert.equal(first.data.cached, false);
      assert.equal(externalFetchCount, 1);

      const second = await apiRequest("/api/open-banking/ifsc/SBIN0000691", {
        token: ownerToken,
        businessId,
      });
      assert.equal(second.status, 200);
      assert.equal(second.data.cached, true);
      assert.equal(externalFetchCount, 1);

      const missing = await apiRequest("/api/open-banking/ifsc/XXXX0000000", {
        token: ownerToken,
        businessId,
      });
      assert.equal(missing.status, 404);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
