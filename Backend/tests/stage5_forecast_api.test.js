const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "test_stage5_forecast_secret_32_chars_minimum";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.DISABLE_CRON = "true";

const app = require("../index");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const { OperatingExpenseModel } = require("../model/OperatingExpenseModel");
const { RecurringRuleModel } = require("../model/RecurringRuleModel");
const { ForecastSnapshotModel } = require("../model/ForecastSnapshotModel");

const ISOLATED_DB_NAME = `arthsphere_stage5_fc_${Date.now()}_${Math.floor(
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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

async function waitForHealth(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return true;
    } catch (_) {
      // Wait for uvicorn startup
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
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

  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }

  return { status: response.status, data };
}

describe("Stage 5: 13-Week Cash-Flow Forecast, ML Service Integration, What-If Simulator, Anomalies & Accuracy", () => {
  let ownerToken;
  let viewerToken;
  let businessId;
  let customerId;
  let supplierId;
  let openInvoiceId;
  let openBillId;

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
      OperatingExpenseModel.init(),
      RecurringRuleModel.init(),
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

    const reg = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Meera Nair",
        email: "meera@nairlogistics.in",
        password: "StrongPassword123!",
        businessName: "Nair Logistics",
      },
    });
    ownerToken = reg.data.token;
    businessId = reg.data.business.id;

    // Add a VIEWER member directly for RBAC checks
    const viewerReg = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: "Viewer User",
        email: "viewer@nairlogistics.in",
        password: "StrongPassword123!",
        businessName: "Other Biz",
      },
    });
    viewerToken = viewerReg.data.token;
    await BusinessMembershipModel.create({
      businessId,
      userId: viewerReg.data.user.id,
      role: "VIEWER",
    });

    await apiRequest("/api/businesses/current", {
      method: "PATCH",
      token: ownerToken,
      businessId,
      body: {
        gstin: "27AABCN1234F1Z2",
        openingCashBalance: 6000000, // ₹60,000 opening cash
        safetyThreshold: 5000000, // ₹50,000 safety floor
      },
    });

    const cust = await apiRequest("/api/customers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        name: "SlowPayer Wholesale",
        email: "ap@slowpayer.in",
        gstin: "27AAACS2222F1Z8",
      },
    });
    customerId = cust.data.customer._id;

    const sup = await apiRequest("/api/suppliers", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        name: "Prime Fuel Depot",
        email: "billing@primefuel.in",
        gstin: "27AAACP3333F1Z1",
      },
    });
    supplierId = sup.data.supplier._id;

    // Historical settled invoice paid 14 days late to train customer delay prior
    const paidInv = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId,
        invoiceNumber: "INV-HIST-001",
        issueDate: "2026-10-01T00:00:00.000Z",
        dueDate: "2026-10-10T00:00:00.000Z",
        lineItems: [{ description: "Freight Contract", quantity: 1, unitPrice: 1000000 }],
        taxAmount: 180000,
        status: "ISSUED",
      },
    });
    await apiRequest(`/api/invoices/${paidInv.data.invoice._id}/payments`, {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        amount: 1180000,
        paymentDate: "2026-10-24T00:00:00.000Z",
        method: "BANK_TRANSFER",
      },
    });

    // Open receivable due in ~12 days
    const openInv = await apiRequest("/api/invoices", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        customerId,
        invoiceNumber: "INV-OPEN-002",
        issueDate: "2026-12-01T00:00:00.000Z",
        dueDate: "2026-12-20T00:00:00.000Z",
        lineItems: [{ description: "Warehouse Dispatch", quantity: 1, unitPrice: 2500000 }],
        taxAmount: 450000,
        status: "ISSUED",
      },
    });
    openInvoiceId = openInv.data.invoice._id;

    // Open supplier bill due soon that pushes cash temporarily near/below threshold
    const billRes = await apiRequest("/api/supplier-bills", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        supplierId,
        billNumber: "BILL-FUEL-101",
        issueDate: "2026-12-05T00:00:00.000Z",
        dueDate: "2026-12-15T00:00:00.000Z",
        lineItems: [{ description: "Diesel Bulk", quantity: 1, unitPrice: 3500000 }],
        taxAmount: 0,
        status: "RECEIVED",
      },
    });
    openBillId = billRes.data.supplierBill._id;

    // Seed normal expenses + 1 statistical outlier for anomaly detection
    const normalAmounts = [120000, 125000, 118000, 122000, 121000, 119000];
    for (let i = 0; i < normalAmounts.length; i++) {
      await OperatingExpenseModel.create({
        businessId,
        description: `Office Internet & Utilities #${i + 1}`,
        category: "UTILITIES",
        amount: normalAmounts[i],
        expenseDate: new Date(Date.UTC(2026, 10, i + 1)),
        status: "PAID",
        paymentDate: new Date(Date.UTC(2026, 10, i + 1)),
        paymentMethod: "BANK_TRANSFER",
      });
    }
    await OperatingExpenseModel.create({
      businessId,
      description: "Sudden Emergency Generator Repair",
      category: "MAINTENANCE",
      amount: 4500000, // ₹45,000 vs ~₹1,200 baseline -> clear anomaly
      expenseDate: new Date(Date.UTC(2026, 11, 2)),
      status: "UNPAID",
    });

    // Monthly recurring rule
    await apiRequest("/api/recurring-rules", {
      method: "POST",
      token: ownerToken,
      businessId,
      body: {
        name: "Depot Rent",
        ruleType: "EXPENSE",
        frequency: "MONTHLY",
        nextRunDate: "2026-12-25T00:00:00.000Z",
        template: {
          description: "Depot Monthly Lease",
          category: "RENT",
          amount: 1500000,
          status: "UNPAID",
        },
      },
    });
  });

  after(async () => {
    delete process.env.ML_SERVICE_URL;
    delete app.locals.invoiceTransactionOptions;
    delete app.locals.supplierBillTransactionOptions;
    delete process.env.DISABLE_CRON;
    delete process.env.DISABLE_RATE_LIMIT;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
  });

  it("returns 13-week forecast with monotonic quantiles and GST liability via Node fallback when ML service is offline", async () => {
    const prevUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = "http://127.0.0.1:59999";
    try {
      const res = await apiRequest(
        "/api/forecast/13-week?asOfDate=2026-12-08T00:00:00.000Z",
        { token: ownerToken, businessId }
      );
      assert.equal(res.status, 200);
      assert.equal(res.data.engine, "node-hybrid-fallback");
      assert.equal(res.data.weeks.length, 13);

      for (const w of res.data.weeks) {
        assert.ok(w.p10ClosingPaise <= w.p50ClosingPaise);
        assert.ok(w.p50ClosingPaise <= w.p90ClosingPaise);
      }

      assert.ok(res.data.deficitWeeks.length >= 1, "Expected deficit week from ₹35k bill + ₹15k rent");
      assert.ok(res.data.deficitDrivers.length >= 1, "Expected explainable deficit drivers");
      const hasDelayedDriver = res.data.deficitDrivers.some(
        (d) => d.driverType === "DELAYED_RECEIVABLE"
      );
      assert.ok(hasDelayedDriver, "Expected SlowPayer receivable flagged as delayed driver");
    } finally {
      if (prevUrl === undefined) delete process.env.ML_SERVICE_URL;
      else process.env.ML_SERVICE_URL = prevUrl;
    }
  });

  it("integrates live Python FastAPI scikit-learn ml-service when running", async () => {
    const mlDir = path.resolve(__dirname, "../../ml-service");
    const venvPython = path.join(mlDir, ".venv", "Scripts", "python.exe");
    if (!fs.existsSync(venvPython)) {
      return; // Skip only if venv not present on host
    }

    const mlPort = await getFreePort();
    const mlUrl = `http://127.0.0.1:${mlPort}`;
    const child = spawn(
      venvPython,
      ["-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", String(mlPort)],
      { cwd: mlDir, stdio: "ignore" }
    );

    const prevUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = mlUrl;

    try {
      const ready = await waitForHealth(mlUrl, 30000);
      assert.equal(ready, true, "Python ml-service failed to become healthy");

      const fc = await apiRequest(
        "/api/forecast/13-week?asOfDate=2026-12-08T00:00:00.000Z&refresh=true",
        { token: ownerToken, businessId }
      );
      assert.equal(fc.status, 200);
      assert.equal(fc.data.engine, "python-ml-service");
      assert.equal(fc.data.weeks.length, 13);
      assert.ok(fc.data.modelDetails.simulationDraws >= 100);

      const catRes = await apiRequest("/api/forecast/suggest-category", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { description: "Monthly Broadband Internet Bill" },
      });
      assert.equal(catRes.status, 200);
      assert.equal(catRes.data.suggestedCategory, "UTILITIES");

      const anomRes = await apiRequest("/api/forecast/anomalies", {
        token: ownerToken,
        businessId,
      });
      assert.equal(anomRes.status, 200);
      assert.ok(anomRes.data.anomalyCount >= 1);
    } finally {
      child.kill("SIGTERM");
      if (prevUrl === undefined) delete process.env.ML_SERVICE_URL;
      else process.env.ML_SERVICE_URL = prevUrl;
    }
  });

  it("runs counterfactual What-If simulations comparing extra burn and bill deferral", async () => {
    const prevUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = "http://127.0.0.1:59999";
    try {
      const burnRes = await apiRequest("/api/forecast/simulate", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          asOfDate: "2026-12-08T00:00:00.000Z",
          simulation: {
            extraMonthlyExpensePaise: 2000000, // +₹20,000/month
            invoiceDelayShifts: { [openInvoiceId]: 14 },
          },
        },
      });
      assert.equal(burnRes.status, 200);
      assert.ok(burnRes.data.comparison.minCashDeltaPaise < 0);

      const deferRes = await apiRequest("/api/forecast/simulate", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {
          asOfDate: "2026-12-08T00:00:00.000Z",
          simulation: {
            billDeferrals: { [openBillId]: 35 },
          },
        },
      });
      assert.equal(deferRes.status, 200);
      assert.ok(deferRes.data.comparison.minCashDeltaPaise >= 0);
    } finally {
      if (prevUrl === undefined) delete process.env.ML_SERVICE_URL;
      else process.env.ML_SERVICE_URL = prevUrl;
    }
  });

  it("detects statistical expense outliers and suggests categories in Node fallback mode", async () => {
    const prevUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = "http://127.0.0.1:59999";
    try {
      const anom = await apiRequest("/api/forecast/anomalies", {
        token: ownerToken,
        businessId,
      });
      assert.equal(anom.status, 200);
      assert.ok(anom.data.anomalyCount >= 1);
      assert.ok(
        anom.data.anomalies.some((a) =>
          a.description.includes("Emergency Generator Repair")
        )
      );

      const cat = await apiRequest("/api/forecast/suggest-category", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { description: "Warehouse Rent December" },
      });
      assert.equal(cat.status, 200);
      assert.equal(cat.data.suggestedCategory, "RENT");

      const badCat = await apiRequest("/api/forecast/suggest-category", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: { description: "   " },
      });
      assert.equal(badCat.status, 400);
    } finally {
      if (prevUrl === undefined) delete process.env.ML_SERVICE_URL;
      else process.env.ML_SERVICE_URL = prevUrl;
    }
  });

  it("saves forecast snapshots, computes closed-loop accuracy MAPE, and enforces RBAC", async () => {
    const prevUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = "http://127.0.0.1:59999";
    try {
      const viewerRead = await apiRequest("/api/forecast/13-week", {
        token: viewerToken,
        businessId,
      });
      assert.equal(viewerRead.status, 200);

      const viewerSnap = await apiRequest("/api/forecast/snapshots", {
        method: "POST",
        token: viewerToken,
        businessId,
        body: {},
      });
      assert.equal(viewerSnap.status, 403);

      const snapRes = await apiRequest("/api/forecast/snapshots", {
        method: "POST",
        token: ownerToken,
        businessId,
        body: {},
      });
      assert.equal(snapRes.status, 201);
      assert.equal(snapRes.data.snapshot.weeks.length, 13);

      const accRes = await apiRequest("/api/forecast/accuracy", {
        token: ownerToken,
        businessId,
      });
      assert.equal(accRes.status, 200);
      assert.equal(accRes.data.snapshotCount, 1);
      assert.equal(typeof accRes.data.averageMapePct, "number");
    } finally {
      if (prevUrl === undefined) delete process.env.ML_SERVICE_URL;
      else process.env.ML_SERVICE_URL = prevUrl;
    }
  });
});
