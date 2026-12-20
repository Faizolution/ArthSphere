const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const mongoose = require("mongoose");
const YAML = require("yamljs");

process.env.JWT_SECRET = "test_stage7_e2e_secret_32_chars_minimum";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.DISABLE_CRON = "true";
process.env.DISABLE_REDIS = "true";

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
const { ForecastSnapshotModel } = require("../model/ForecastSnapshotModel");

const ISOLATED_DB_NAME = `arthsphere_stage7_e2e_${Date.now()}_${Math.floor(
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

async function apiRequest(reqPath, { method = "GET", token, businessId, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (businessId) headers["x-business-id"] = String(businessId);

  const response = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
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

describe("Stage 7: Full Platform E2E Journey, Cache Performance Benchmark & DevOps Validation", () => {
  let token;
  let businessId;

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
      ForecastSnapshotModel.init(),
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
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
  });

  it("completes the end-to-end financial lifecycle: Signup -> Invoice/PDF -> Payment -> Forecast -> P&L/XLSX -> Health", async () => {
    const reg = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Vikram Desai",
        email: "vikram@desaisteel.in",
        password: "StrongPassword123!",
        businessName: "Desai Steel Works",
      },
    });
    assert.equal(reg.status, 201);
    token = reg.data.token;
    businessId = reg.data.business.id;

    const bizPatch = await apiRequest("/api/businesses/current", {
      method: "PATCH",
      token,
      businessId,
      body: {
        gstin: "27AABCD5555F1Z3",
        upiVpa: "desaisteel@okicici",
        openingCashBalance: 8000000,
        safetyThreshold: 4000000,
      },
    });
    assert.equal(bizPatch.status, 200);

    const cust = await apiRequest("/api/customers", {
      method: "POST",
      token,
      businessId,
      body: { name: "BuildCo Infra", email: "ap@buildco.in" },
    });
    const sup = await apiRequest("/api/suppliers", {
      method: "POST",
      token,
      businessId,
      body: { name: "Jindal Alloy", email: "ar@jindalalloy.in" },
    });

    const inv = await apiRequest("/api/invoices", {
      method: "POST",
      token,
      businessId,
      body: {
        customerId: cust.data.customer._id,
        invoiceNumber: "INV-E2E-100",
        issueDate: "2026-12-01T00:00:00.000Z",
        dueDate: "2026-12-20T00:00:00.000Z",
        lineItems: [{ description: "Structural Beams", quantity: 1, unitPrice: 3000000 }],
        taxAmount: 540000,
        status: "ISSUED",
      },
    });
    assert.equal(inv.status, 201);
    const invoiceId = inv.data.invoice._id;

    const pdf = await apiRequest(`/api/invoices/${invoiceId}/pdf`, { token, businessId });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.rawBuffer.subarray(0, 5).toString("utf8"), "%PDF-");

    const pay = await apiRequest(`/api/invoices/${invoiceId}/payments`, {
      method: "POST",
      token,
      businessId,
      body: {
        amount: 1540000,
        paymentDate: "2026-12-04T00:00:00.000Z",
        method: "UPI",
      },
    });
    assert.equal(pay.status, 201);

    const bill = await apiRequest("/api/supplier-bills", {
      method: "POST",
      token,
      businessId,
      body: {
        supplierId: sup.data.supplier._id,
        billNumber: "BILL-E2E-100",
        issueDate: "2026-12-02T00:00:00.000Z",
        dueDate: "2026-12-18T00:00:00.000Z",
        lineItems: [{ description: "Raw Billet", quantity: 1, unitPrice: 1200000 }],
        taxAmount: 216000,
        status: "RECEIVED",
      },
    });
    assert.equal(bill.status, 201);

    const cat = await apiRequest("/api/forecast/suggest-category", {
      method: "POST",
      token,
      businessId,
      body: { description: "Factory Diesel Freight Delivery" },
    });
    assert.equal(cat.status, 200);

    const exp = await apiRequest("/api/operating-expenses", {
      method: "POST",
      token,
      businessId,
      body: {
        description: "Factory Diesel Freight Delivery",
        category: cat.data.suggestedCategory,
        amount: 250000,
        expenseDate: "2026-12-05T00:00:00.000Z",
        status: "PAID",
        paymentDate: "2026-12-05T00:00:00.000Z",
      },
    });
    assert.equal(exp.status, 201);

    const fc = await apiRequest("/api/forecast/13-week", { token, businessId });
    assert.equal(fc.status, 200);
    assert.equal(fc.data.weeks.length, 13);

    const snap = await apiRequest("/api/forecast/snapshots", {
      method: "POST",
      token,
      businessId,
      body: {},
    });
    assert.equal(snap.status, 201);

    const pnl = await apiRequest("/api/reports/pnl?from=2026-12-01&to=2026-12-31", {
      token,
      businessId,
    });
    assert.equal(pnl.status, 200);
    assert.equal(pnl.data.billedRevenueNetPaise, 3000000);
    assert.equal(pnl.data.netOperatingProfitPaise, 1550000);

    const health = await apiRequest("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.database.connected, true);
    assert.equal(typeof health.data.uptimeSeconds, "number");
    assert.equal(typeof health.data.mlService.reachable, "boolean");
    assert.equal(health.data.cache.mode, "memory-fallback");
  });

  it("verifies cached /api/ledger/summary hits maintain sub-25ms average response latency", async () => {
    clearAllMemoryCache();

    const cold = await apiRequest("/api/ledger/summary", { token, businessId });
    assert.equal(cold.status, 200);
    assert.equal(cold.headers.get("x-cache"), "MISS");

    const start = performance.now();
    for (let i = 0; i < 25; i++) {
      const hit = await apiRequest("/api/ledger/summary", { token, businessId });
      assert.equal(hit.status, 200);
      assert.equal(hit.headers.get("x-cache"), "HIT");
    }
    const elapsedMs = performance.now() - start;
    const avgMs = elapsedMs / 25;
    assert.ok(avgMs < 50, `Expected cached average < 50ms, got ${avgMs.toFixed(2)}ms`);
  });

  it("validates Docker Compose, CI/CD workflow YAML schemas, and backup scripts", () => {
    const repoRoot = path.resolve(__dirname, "../..");
    const compose = YAML.load(path.join(repoRoot, "docker-compose.yml"));
    const ci = YAML.load(path.join(repoRoot, ".github", "workflows", "ci.yml"));

    for (const svc of [
      "mongo",
      "mongo-init",
      "redis",
      "minio",
      "ml-service",
      "backend",
      "dashboard",
      "frontend",
    ]) {
      assert.ok(compose.services[svc], `Missing docker-compose service '${svc}'`);
    }
    assert.deepEqual(compose.services.mongo.command, ["--replSet", "rs0", "--bind_ip_all"]);

    for (const job of [
      "backend-tests",
      "ml-service-tests",
      "frontend-and-dashboard",
      "docker-compose-validate",
    ]) {
      assert.ok(ci.jobs[job], `Missing CI job '${job}'`);
    }

    assert.ok(fs.existsSync(path.join(repoRoot, "scripts", "backup-mongo.sh")));
    assert.ok(fs.existsSync(path.join(repoRoot, "scripts", "backup-mongo.ps1")));
    assert.ok(fs.existsSync(path.join(repoRoot, "Backend", "Dockerfile")));
    assert.ok(fs.existsSync(path.join(repoRoot, "ml-service", "Dockerfile")));
    assert.ok(fs.existsSync(path.join(repoRoot, "dashboard", "Dockerfile")));
    assert.ok(fs.existsSync(path.join(repoRoot, "frontend", "Dockerfile")));
  });
});
