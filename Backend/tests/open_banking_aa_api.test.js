const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const http = require("node:http");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "test_open_banking_aa_secret_32_chars_min";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.DISABLE_CRON = "true";
process.env.DISABLE_REDIS = "true";
process.env.SETU_WEBHOOK_SECRET = "test_setu_hmac_secret_987";

const app = require("../index");
const {
  parsePlaidTransactions,
  parseSetuFiTransactions,
} = require("../services/accountAggregatorService");
const { closeQueueResources } = require("../queues/automationQueue");
const { closeRedis, clearAllMemoryCache } = require("../utils/redisClient");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { BankSyncConsentModel } = require("../model/BankSyncConsentModel");

const ISOLATED_DB_NAME = `arthsphere_aa_${Date.now()}_${Math.floor(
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
    body:
      body !== undefined
        ? typeof body === "string"
          ? body
          : JSON.stringify(body)
        : undefined,
  });

  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

describe("Open Banking: Setu Account Aggregator (AA) Consent, FI Feed, Webhook & Reconciliation", () => {
  let ownerToken;
  let businessId;
  let invoiceId;

  before(async () => {
    delete process.env.PLAID_CLIENT_ID;
    delete process.env.PLAID_SECRET;
    delete process.env.SETU_CLIENT_ID;
    delete process.env.SETU_CLIENT_SECRET;
    delete process.env.SETU_PRODUCT_INSTANCE_ID;

    await mongoose.connect(LOCAL_MONGO_URI);
    await Promise.all([
      UserModel.init(),
      BusinessModel.init(),
      BusinessMembershipModel.init(),
      CustomerModel.init(),
      InvoiceModel.init(),
      PaymentReceiptModel.init(),
      BankSyncConsentModel.init(),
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
        name: "Aarav Mehta",
        email: "aarav@mehtatraders.in",
        password: "StrongPassword123!",
        businessName: "Mehta Traders",
      },
    });
    ownerToken = reg.data.token;
    businessId = reg.data.business.id;

    const cust = await apiRequest("/api/customers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { name: "Kaveri Retail", email: "ap@kaveri.in" },
    });

    const inv = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId: cust.data.customer._id,
        invoiceNumber: "INV-AA-501",
        issueDate: "2026-12-01T00:00:00.000Z",
        dueDate: "2026-12-15T00:00:00.000Z",
        lineItems: [{ description: "Steel Coils", quantity: 1, unitPrice: 2000000 }],
        taxAmount: 360000,
        status: "ISSUED",
      },
    });
    invoiceId = inv.data.invoice._id;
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
    delete process.env.SETU_WEBHOOK_SECRET;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
  });

  it("parses ReBIT / Setu FI nested JSON transactions into integer paise", () => {
    const parsed = parseSetuFiTransactions({
      fips: [
        {
          accounts: [
            {
              data: {
                account: {
                  transactions: {
                    transaction: [
                      {
                        type: "CREDIT",
                        amount: "12500.50",
                        narration: "NEFT INV-AA-501",
                        txnId: "TXN9981",
                        valueDate: "2026-12-05",
                      },
                      {
                        type: "DEBIT",
                        amount: "3200.00",
                        narration: "BILL-101 PAYMENT",
                        txnId: "TXN9982",
                        valueDate: "2026-12-06",
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      ],
    });

    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].direction, "CREDIT");
    assert.equal(parsed[0].amountPaise, 1250050);
    assert.equal(parsed[0].reference, "TXN9981");
    assert.equal(parsed[1].direction, "DEBIT");
    assert.equal(parsed[1].amountPaise, 320000);
  });

  it("completes AA consent -> sandbox approval -> bank feed fetch -> reconciliation commit flow", async () => {
    const statusRes = await apiRequest("/api/open-banking/status", {
      token: ownerToken,
      businessId,
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.mode, "sandbox-simulated");
    assert.ok(statusRes.data.missingKeys.includes("PLAID_CLIENT_ID"));

    const plaidRows = parsePlaidTransactions([
      {
        transaction_id: "plaid-tx-1",
        date: "2026-12-05",
        merchant_name: "AWS Cloud",
        amount: 250.75, // Positive in Plaid = outflow (DEBIT)
      },
      {
        transaction_id: "plaid-tx-2",
        date: "2026-12-06",
        name: "Customer Wire Payment",
        amount: -1500.0, // Negative in Plaid = inflow (CREDIT)
      },
    ]);
    assert.equal(plaidRows.length, 2);
    assert.equal(plaidRows[0].direction, "DEBIT");
    assert.equal(plaidRows[0].amountPaise, 25075);
    assert.equal(plaidRows[1].direction, "CREDIT");
    assert.equal(plaidRows[1].amountPaise, 150000);

    const plaidLink = await apiRequest("/api/open-banking/plaid/link-sandbox", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {},
    });
    assert.equal(plaidLink.status, 201);
    assert.equal(plaidLink.data.consent.provider, "PLAID");
    assert.equal(plaidLink.data.consent.status, "ACTIVE");
    assert.equal(plaidLink.data.consent.externalAccessToken, undefined);

    const badConsent = await apiRequest("/api/open-banking/consents", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { vua: "not-a-vua" },
    });
    assert.equal(badConsent.status, 400);

    const created = await apiRequest("/api/open-banking/consents", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { vua: "9876543210@onemoney" },
    });
    assert.equal(created.status, 201);
    const consentId = created.data.consent._id;
    assert.equal(created.data.consent.status, "PENDING");

    // Fetch before approval fails cleanly
    const premature = await apiRequest(
      `/api/open-banking/consents/${consentId}/fetch-transactions`,
      { method: "POST", token: ownerToken, businessId, body: {} }
    );
    assert.equal(premature.status, 400);

    // Approve in sandbox
    const synced = await apiRequest(`/api/open-banking/consents/${consentId}/sync`, {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { simulateApprove: true },
    });
    assert.equal(synced.status, 200);
    assert.equal(synced.data.consent.status, "ACTIVE");

    // Fetch FI feed and match invoice
    const feed = await apiRequest(
      `/api/open-banking/consents/${consentId}/fetch-transactions`,
      { method: "POST", token: ownerToken, businessId, body: {} }
    );
    assert.equal(feed.status, 200);
    assert.ok(feed.data.transactions.length >= 1);
    assert.ok(feed.data.reconciliationPreview.matchedCount >= 1);

    const matchedProposal = feed.data.reconciliationPreview.proposals.find(
      (p) => p.suggestedMatch && String(p.suggestedMatch.entityId) === String(invoiceId)
    );
    assert.ok(matchedProposal, "Expected AA bank credit to match INV-AA-501");

    const commitRes = await apiRequest("/api/reconciliation/commit", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        batchId: feed.data.reconciliationPreview.batchId,
        matches: [
          {
            rowIndex: matchedProposal.rowIndex,
            entityType: matchedProposal.suggestedMatch.entityType,
            entityId: matchedProposal.suggestedMatch.entityId,
            amountPaise: matchedProposal.amountPaise,
            date: matchedProposal.date,
            reference: matchedProposal.reference,
          },
        ],
      },
    });
    assert.equal(commitRes.status, 200);
    assert.equal(commitRes.data.committedCount, 1);
  });

  it("verifies HMAC-signed Setu AA consent webhook callbacks", async () => {
    const created = await apiRequest("/api/open-banking/consents", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: { vua: "9811112222@finvu" },
    });
    const externalConsentId = created.data.consent.externalConsentId;

    const payload = JSON.stringify({
      consentId: externalConsentId,
      status: "ACTIVE",
    });

    const badSig = await apiRequest("/api/webhooks/setu-aa", {
      method: "POST",
      headers: { "x-setu-signature": "invalid_sig" },
      body: payload,
    });
    assert.equal(badSig.status, 401);

    const validSig = crypto
      .createHmac("sha256", process.env.SETU_WEBHOOK_SECRET)
      .update(payload)
      .digest("hex");

    const okRes = await apiRequest("/api/webhooks/setu-aa", {
      method: "POST",
      headers: { "x-setu-signature": validSig },
      body: payload,
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.data.updated, true);
    assert.equal(okRes.data.status, "ACTIVE");
  });
});
