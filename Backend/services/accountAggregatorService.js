const crypto = require("crypto");
const { BankSyncConsentModel } = require("../model/BankSyncConsentModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { previewBankReconciliation } = require("./reconciliationService");
const { emitBusinessEvent } = require("./eventBusService");
const { assertValidBusinessId } = require("./businessIntegrityService");
const { rupeesToPaise, isValidObjectId } = require("../utils/monetary");
const { getCachedJson, setCachedJson } = require("../utils/redisClient");
const { ServiceError } = require("../utils/ServiceError");

const REQUIRED_PLAID_ENV_KEYS = ["PLAID_CLIENT_ID", "PLAID_SECRET"];
const REQUIRED_SETU_ENV_KEYS = [
  "SETU_CLIENT_ID",
  "SETU_CLIENT_SECRET",
  "SETU_PRODUCT_INSTANCE_ID",
];

let cachedAccessToken = null;
let cachedTokenExpiresAt = 0;

function getPlaidConfig() {
  const missingKeys = REQUIRED_PLAID_ENV_KEYS.filter(
    (k) => !process.env[k] || !String(process.env[k]).trim()
  );
  const env = (process.env.PLAID_ENV || "sandbox").trim().toLowerCase();
  const baseUrl =
    env === "production"
      ? "https://production.plaid.com"
      : env === "development"
      ? "https://development.plaid.com"
      : "https://sandbox.plaid.com";

  return {
    configured: missingKeys.length === 0,
    env,
    baseUrl,
    clientId: process.env.PLAID_CLIENT_ID || "",
    secret: process.env.PLAID_SECRET || "",
    missingKeys,
  };
}

function getSetuConfig() {
  const missingKeys = REQUIRED_SETU_ENV_KEYS.filter(
    (k) => !process.env[k] || !String(process.env[k]).trim()
  );
  const configured = missingKeys.length === 0;
  return {
    configured,
    mode: configured ? "setu-live" : "sandbox-simulated",
    baseUrl: process.env.SETU_BASE_URL || "https://fiu-sandbox.setu.co/v2",
    authUrl:
      process.env.SETU_AUTH_URL ||
      "https://orgservice-prod.setu.co/v1/users/login",
    clientId: process.env.SETU_CLIENT_ID || "",
    clientSecret: process.env.SETU_CLIENT_SECRET || "",
    productInstanceId: process.env.SETU_PRODUCT_INSTANCE_ID || "",
    redirectUrl:
      process.env.SETU_REDIRECT_URL || "http://localhost:3001/automation",
    missingKeys,
  };
}

function getProviderStatus() {
  const plaid = getPlaidConfig();
  const setu = getSetuConfig();

  let activeProvider = "SANDBOX_SIMULATED";
  let mode = "sandbox-simulated";
  if (plaid.configured) {
    activeProvider = "PLAID";
    mode = "plaid-sandbox";
  } else if (setu.configured) {
    activeProvider = "SETU_AA";
    mode = "setu-live";
  }

  return {
    provider: activeProvider,
    configured: plaid.configured || setu.configured,
    mode,
    baseUrl: plaid.configured ? plaid.baseUrl : setu.baseUrl,
    missingKeys: plaid.configured ? [] : plaid.missingKeys,
    plaid: {
      configured: plaid.configured,
      env: plaid.env,
      missingKeys: plaid.missingKeys,
    },
    setu: {
      configured: setu.configured,
      baseUrl: setu.baseUrl,
      missingKeys: setu.missingKeys,
    },
  };
}

async function callPlaidApi(cfg, endpoint, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  if (typeof timer.unref === "function") timer.unref();

  try {
    const resp = await fetch(`${cfg.baseUrl}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: cfg.clientId,
        secret: cfg.secret,
        ...body,
      }),
      signal: controller.signal,
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err = new ServiceError(
        data?.error_message || `Plaid API error (${resp.status})`,
        data?.error_code || "PLAID_API_ERROR",
        resp.status >= 400 && resp.status < 500 ? resp.status : 502
      );
      err.plaidErrorCode = data?.error_code;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function getSetuBearerToken(cfg) {
  if (cachedAccessToken && Date.now() < cachedTokenExpiresAt) {
    return cachedAccessToken;
  }

  const resp = await fetch(cfg.authUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      client: "bridge",
    },
    body: JSON.stringify({
      clientID: cfg.clientId,
      secret: cfg.clientSecret,
      grant_type: "client_credentials",
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new ServiceError(
      `Setu AA authentication failed (${resp.status}): ${errText || "Check credentials"}`,
      "SETU_AUTH_FAILED",
      502
    );
  }

  const data = await resp.json();
  const token = data.access_token || data.token;
  if (!token) {
    throw new ServiceError(
      "Setu AA auth response missing access_token.",
      "SETU_AUTH_FAILED",
      502
    );
  }
  const expiresInSec = Number(data.expires_in || 300);
  cachedAccessToken = token;
  cachedTokenExpiresAt = Date.now() + Math.max(30, expiresInSec - 30) * 1000;
  return token;
}

async function callSetuApi(cfg, path, { method = "GET", body } = {}) {
  const token = await getSetuBearerToken(cfg);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  if (typeof timer.unref === "function") timer.unref();

  try {
    const resp = await fetch(`${cfg.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "x-product-instance-id": cfg.productInstanceId,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new ServiceError(
        data?.errorMsg || data?.message || `Setu AA API error (${resp.status})`,
        "SETU_API_ERROR",
        resp.status >= 400 && resp.status < 500 ? resp.status : 502
      );
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function validateVua(vua) {
  const clean = typeof vua === "string" ? vua.trim() : "";
  if (!clean || !/^[a-zA-Z0-9._-]{3,}@[a-zA-Z0-9.-]{2,}$/.test(clean)) {
    throw new ServiceError(
      "Provide a valid Account Aggregator VUA (e.g. 9876543210@onemoney).",
      "INVALID_AA_VUA",
      400,
      { field: "vua" }
    );
  }
  return clean;
}

/**
 * Normalizes Plaid `/transactions/get` payloads into ArthSphere integer-paise rows.
 * Per Plaid spec: positive amount = money leaving account (DEBIT); negative = inflow (CREDIT).
 */
function parsePlaidTransactions(txns) {
  if (!Array.isArray(txns)) return [];
  const normalized = [];
  for (const tx of txns) {
    const num = Number(tx.amount);
    if (!Number.isFinite(num) || num === 0) continue;
    const direction = num < 0 ? "CREDIT" : "DEBIT";
    const parsedDate = new Date(tx.date || tx.authorized_date || Date.now());
    normalized.push({
      rowIndex: normalized.length,
      date: Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString(),
      description: String(
        tx.merchant_name || tx.name || "Plaid Bank Entry"
      ).trim(),
      reference: String(tx.transaction_id || `PLAID-${normalized.length + 1}`).trim(),
      direction,
      amountPaise: rupeesToPaise(Math.abs(num)),
    });
  }
  return normalized;
}

/**
 * Normalizes ReBIT / Setu AA Financial Information (FI) JSON payloads
 * into ArthSphere integer-paise bank statement rows.
 */
function parseSetuFiTransactions(fiPayload) {
  const normalized = [];
  const fipList = Array.isArray(fiPayload?.fips) ? fiPayload.fips : [];

  for (const fip of fipList) {
    const accounts = Array.isArray(fip?.accounts) ? fip.accounts : [];
    for (const acc of accounts) {
      const txns = Array.isArray(acc?.data?.account?.transactions?.transaction)
        ? acc.data.account.transactions.transaction
        : Array.isArray(acc?.transactions)
        ? acc.transactions
        : [];

      for (const tx of txns) {
        const amtNum = Number(tx.amount);
        if (!Number.isFinite(amtNum) || amtNum <= 0) continue;
        const rawType = String(tx.type || "CREDIT").toUpperCase();
        const direction = rawType.startsWith("D") ? "DEBIT" : "CREDIT";
        const parsedDate = new Date(
          tx.valueDate || tx.transactionTimestamp || Date.now()
        );
        normalized.push({
          rowIndex: normalized.length,
          date: Number.isNaN(parsedDate.getTime())
            ? new Date().toISOString()
            : parsedDate.toISOString(),
          description: String(tx.narration || tx.mode || "AA Bank Entry").trim(),
          reference: String(tx.txnId || tx.reference || `AA-${normalized.length + 1}`).trim(),
          direction,
          amountPaise: rupeesToPaise(amtNum),
        });
      }
    }
  }

  return normalized;
}

function sanitizeConsentDoc(doc) {
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete obj.externalAccessToken;
  return obj;
}

async function listConsents({ businessId }) {
  assertValidBusinessId(businessId);
  const items = await BankSyncConsentModel.find({ businessId })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  return { items: items.map(sanitizeConsentDoc), provider: getProviderStatus() };
}

/**
 * Links a live Plaid Sandbox bank item (using `/sandbox/public_token/create` + `/item/public_token/exchange`)
 * when PLAID_CLIENT_ID & PLAID_SECRET are configured, or creates an active local sandbox connection otherwise.
 */
async function linkPlaidSandbox({
  businessId,
  institutionId = "ins_109508",
  institutionName = "First Platypus Bank (Plaid Sandbox)",
  fromDate,
  toDate,
}) {
  assertValidBusinessId(businessId);
  const plaidCfg = getPlaidConfig();

  const end = toDate ? new Date(toDate) : new Date();
  const start = fromDate
    ? new Date(fromDate)
    : new Date(end.getTime() - 90 * 86400000);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    start.getTime() > end.getTime()
  ) {
    throw new ServiceError("Invalid date range.", "INVALID_DATE_RANGE", 400);
  }

  let externalConsentId;
  let externalAccessToken;
  let mode;

  if (plaidCfg.configured) {
    const pubRes = await callPlaidApi(plaidCfg, "/sandbox/public_token/create", {
      institution_id: institutionId,
      initial_products: ["transactions"],
    });
    const exchRes = await callPlaidApi(plaidCfg, "/item/public_token/exchange", {
      public_token: pubRes.public_token,
    });
    externalConsentId = exchRes.item_id;
    externalAccessToken = exchRes.access_token;
    mode = "plaid-sandbox";
  } else {
    externalConsentId = `sandbox-item-${crypto.randomBytes(6).toString("hex")}`;
    mode = "sandbox-simulated";
  }

  const doc = await BankSyncConsentModel.create({
    businessId,
    provider: "PLAID",
    mode,
    vua: String(institutionName).trim(),
    externalConsentId,
    externalAccessToken,
    status: "ACTIVE",
    dataRangeFrom: start,
    dataRangeTo: end,
  });

  return {
    consent: sanitizeConsentDoc(doc),
    provider: getProviderStatus(),
  };
}

/**
 * Initiates a Setu AA v2 consent request (or local sandbox consent when API keys are unset).
 */
async function createConsent({
  businessId,
  vua,
  fromDate,
  toDate,
  redirectUrl,
}) {
  assertValidBusinessId(businessId);
  const cleanVua = validateVua(vua);
  const cfg = getSetuConfig();

  const end = toDate ? new Date(toDate) : new Date();
  const start = fromDate
    ? new Date(fromDate)
    : new Date(end.getTime() - 90 * 86400000);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    start.getTime() > end.getTime()
  ) {
    throw new ServiceError(
      "Invalid AA data date range.",
      "INVALID_DATE_RANGE",
      400
    );
  }

  let externalConsentId;
  let consentUrl;
  let status = "PENDING";

  if (cfg.configured) {
    const body = {
      consentDuration: { unit: "MONTH", value: "3" },
      vua: cleanVua,
      dataRange: {
        from: start.toISOString(),
        to: end.toISOString(),
      },
      fetchType: "PERIODIC",
      consentTypes: ["TRANSACTIONS", "PROFILE", "SUMMARY"],
      fiTypes: ["DEPOSIT"],
      purpose: {
        code: "102",
        text: "ArthSphere automated cash-flow reconciliation and liquidity forecasting",
        category: { type: "Personal Finance / SMB Accounting" },
        refUri: "https://api.rebit.org.in/aa/purpose/102.xml",
      },
      redirectUrl: redirectUrl || cfg.redirectUrl,
    };

    const resData = await callSetuApi(cfg, "/consents", {
      method: "POST",
      body,
    });
    externalConsentId = resData.id || resData.consentId;
    consentUrl = resData.url || "";
    status = String(resData.status || "PENDING").toUpperCase();
  } else {
    externalConsentId = `sandbox-consent-${crypto.randomBytes(6).toString("hex")}`;
    consentUrl = `${redirectUrl || cfg.redirectUrl}?aaConsent=${externalConsentId}&mode=sandbox`;
  }

  const doc = await BankSyncConsentModel.create({
    businessId,
    provider: "SETU_AA",
    mode: cfg.mode,
    vua: cleanVua,
    externalConsentId,
    consentUrl,
    status,
    dataRangeFrom: start,
    dataRangeTo: end,
  });

  return {
    consent: sanitizeConsentDoc(doc),
    provider: getProviderStatus(),
  };
}

/**
 * Refreshes consent status from Setu AA (or marks ACTIVE in sandbox simulation).
 */
async function syncConsentStatus({
  businessId,
  consentRecordId,
  simulateApprove = false,
}) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(consentRecordId)) {
    throw new ServiceError("Malformed consent ID.", "INVALID_CONSENT_ID", 400);
  }

  const doc = await BankSyncConsentModel.findOne({
    _id: consentRecordId,
    businessId,
  });
  if (!doc) {
    throw new ServiceError(
      "Bank sync consent not found in your business.",
      "CONSENT_NOT_FOUND",
      404
    );
  }

  const cfg = getSetuConfig();
  if (doc.mode === "setu-live" && cfg.configured) {
    const resData = await callSetuApi(cfg, `/consents/${doc.externalConsentId}`);
    doc.status = String(resData.status || doc.status).toUpperCase();
  } else if (simulateApprove || doc.mode === "sandbox-simulated") {
    doc.status = "ACTIVE";
  }

  await doc.save();
  return { consent: sanitizeConsentDoc(doc) };
}

/**
 * Fetches bank transactions (Plaid Sandbox `/transactions/get`, Setu AA `/sessions`,
 * or realistic local sandbox feed) and routes them into previewBankReconciliation.
 */
async function fetchTransactionsAndPreview({ businessId, consentRecordId }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(consentRecordId)) {
    throw new ServiceError("Malformed consent ID.", "INVALID_CONSENT_ID", 400);
  }

  const doc = await BankSyncConsentModel.findOne({
    _id: consentRecordId,
    businessId,
  }).select("+externalAccessToken");
  if (!doc) {
    throw new ServiceError(
      "Bank sync consent not found in your business.",
      "CONSENT_NOT_FOUND",
      404
    );
  }

  if (doc.status !== "ACTIVE") {
    throw new ServiceError(
      `Cannot fetch bank feed while consent is '${doc.status}'. Approve consent first.`,
      "CONSENT_NOT_ACTIVE",
      400
    );
  }

  const plaidCfg = getPlaidConfig();
  const setuCfg = getSetuConfig();
  let rows = [];
  let sessionId = "";

  if (
    doc.provider === "PLAID" &&
    doc.mode === "plaid-sandbox" &&
    plaidCfg.configured &&
    doc.externalAccessToken
  ) {
    const reqBody = {
      access_token: doc.externalAccessToken,
      start_date: doc.dataRangeFrom.toISOString().slice(0, 10),
      end_date: doc.dataRangeTo.toISOString().slice(0, 10),
      options: { count: 25, offset: 0 },
    };

    let txData;
    try {
      txData = await callPlaidApi(plaidCfg, "/transactions/get", reqBody);
    } catch (err) {
      if (err.plaidErrorCode === "PRODUCT_NOT_READY") {
        await new Promise((r) => setTimeout(r, 1500));
        txData = await callPlaidApi(plaidCfg, "/transactions/get", reqBody);
      } else {
        throw err;
      }
    }

    sessionId = txData.request_id || `plaid-${Date.now()}`;
    rows = parsePlaidTransactions(txData.transactions || []);
  } else if (doc.mode === "setu-live" && setuCfg.configured) {
    const sessCreate = await callSetuApi(setuCfg, "/sessions", {
      method: "POST",
      body: {
        consentId: doc.externalConsentId,
        dataRange: {
          from: doc.dataRangeFrom.toISOString(),
          to: doc.dataRangeTo.toISOString(),
        },
        format: "json",
      },
    });
    sessionId = sessCreate.id || sessCreate.sessionId;
    const sessData = await callSetuApi(setuCfg, `/sessions/${sessionId}`);
    rows = parseSetuFiTransactions(sessData?.payload || sessData);
  } else {
    sessionId = `sandbox-sess-${crypto.randomBytes(5).toString("hex")}`;
    const [openInvoices, receiptAgg, openBills] = await Promise.all([
      InvoiceModel.find({
        businessId,
        status: { $in: ["ISSUED", "PARTIALLY_PAID"] },
      })
        .limit(2)
        .lean(),
      PaymentReceiptModel.aggregate([
        { $match: { businessId: doc.businessId } },
        { $group: { _id: "$invoiceId", settled: { $sum: "$amount" } } },
      ]),
      SupplierBillModel.find({
        businessId,
        status: { $in: ["RECEIVED", "PARTIALLY_PAID"] },
      })
        .limit(1)
        .lean(),
    ]);

    const paidMap = new Map(receiptAgg.map((r) => [String(r._id), r.settled]));
    const fiSample = { fips: [{ accounts: [{ transactions: [] }] }] };
    const txList = fiSample.fips[0].accounts[0].transactions;

    for (const inv of openInvoices) {
      const remPaise = Math.max(
        0,
        inv.totalAmount - (paidMap.get(String(inv._id)) || 0)
      );
      if (remPaise > 0) {
        txList.push({
          type: "CREDIT",
          amount: (remPaise / 100).toFixed(2),
          narration: `NEFT CR ${inv.invoiceNumber} FROM CUSTOMER`,
          txnId: `FEED-${inv.invoiceNumber}`,
          valueDate: new Date().toISOString().slice(0, 10),
        });
      }
    }
    for (const bill of openBills) {
      txList.push({
        type: "DEBIT",
        amount: (bill.totalAmount / 100).toFixed(2),
        narration: `IMPS DR ${bill.billNumber || "VENDOR"} SETTLEMENT`,
        txnId: `FEED-${bill.billNumber || "BILL"}`,
        valueDate: new Date().toISOString().slice(0, 10),
      });
    }
    if (txList.length === 0) {
      txList.push({
        type: "CREDIT",
        amount: "15000.00",
        narration: "UPI CR SANDBOX CUSTOMER TRANSFER",
        txnId: "FEED-DEMO-001",
        valueDate: new Date().toISOString().slice(0, 10),
      });
    }

    rows = parseSetuFiTransactions(fiSample);
  }

  doc.lastSessionId = sessionId;
  doc.lastSyncedAt = new Date();
  doc.syncedTxnCount = rows.length;
  await doc.save();

  const reconciliationPreview =
    rows.length > 0
      ? await previewBankReconciliation({ businessId, rows })
      : { batchId: null, rowCount: 0, matchedCount: 0, proposals: [] };

  await emitBusinessEvent({
    businessId,
    type: "BANK_FEED_SYNCED",
    payload: {
      provider: doc.provider,
      mode: doc.mode,
      consentId: doc.externalConsentId,
      txnCount: rows.length,
    },
  });

  return {
    mode: doc.mode,
    sessionId,
    consent: sanitizeConsentDoc(doc),
    transactions: rows,
    reconciliationPreview,
  };
}

/**
 * Processes inbound Setu AA consent/FI webhook callbacks with optional HMAC verification.
 */
async function processSetuWebhook({ rawBody, headers, body }) {
  const secret = process.env.SETU_WEBHOOK_SECRET;
  if (secret) {
    const signature = headers["x-setu-signature"];
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody || Buffer.from(JSON.stringify(body || {})))
      .digest("hex");
    const sigBuf = Buffer.from(String(signature || ""), "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (
      sigBuf.length !== expBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expBuf)
    ) {
      throw new ServiceError(
        "Invalid Setu AA webhook signature.",
        "INVALID_WEBHOOK_SIGNATURE",
        401
      );
    }
  }

  const externalConsentId = body?.consentId || body?.data?.consentId;
  const nextStatus = String(
    body?.status || body?.data?.status || ""
  ).toUpperCase();

  if (!externalConsentId) {
    return { received: true, updated: false };
  }

  const consent = await BankSyncConsentModel.findOne({ externalConsentId });
  if (!consent) {
    return { received: true, updated: false };
  }

  if (
    ["PENDING", "ACTIVE", "REJECTED", "REVOKED", "EXPIRED", "FAILED"].includes(
      nextStatus
    )
  ) {
    consent.status = nextStatus;
    await consent.save();
    await emitBusinessEvent({
      businessId: consent.businessId,
      type: "AA_CONSENT_UPDATED",
      payload: {
        consentId: externalConsentId,
        status: nextStatus,
      },
    });
  }

  return {
    received: true,
    updated: true,
    consentId: externalConsentId,
    status: consent.status,
  };
}

/**
 * Resolves Indian bank & branch metadata via Razorpay's public IFSC API
 * (https://ifsc.razorpay.com/<IFSC>, zero keys needed) with 24h caching.
 */
async function lookupIfscDetails(rawCode) {
  const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) {
    throw new ServiceError(
      "Invalid IFSC format. Must be 11 characters (e.g. SBIN0000691).",
      "INVALID_IFSC_CODE",
      400,
      { field: "ifsc" }
    );
  }

  const cacheKey = `arthsphere:ifsc:${code}`;
  const cached = await getCachedJson(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  if (typeof timer.unref === "function") timer.unref();

  try {
    const resp = await fetch(`https://ifsc.razorpay.com/${code}`, {
      signal: controller.signal,
    });
    if (resp.status === 404) {
      throw new ServiceError(
        `IFSC code '${code}' was not found.`,
        "IFSC_NOT_FOUND",
        404
      );
    }
    if (!resp.ok) {
      throw new ServiceError(
        `IFSC lookup service returned HTTP ${resp.status}.`,
        "IFSC_LOOKUP_FAILED",
        502
      );
    }

    const data = await resp.json();
    const normalized = {
      ifsc: data.IFSC || code,
      bank: data.BANK || "",
      branch: data.BRANCH || "",
      address: data.ADDRESS || "",
      city: data.CITY || "",
      state: data.STATE || "",
      district: data.DISTRICT || "",
      upi: Boolean(data.UPI),
      neft: Boolean(data.NEFT),
      rtgs: Boolean(data.RTGS),
      imps: Boolean(data.IMPS),
    };
    await setCachedJson(cacheKey, normalized, 86400);
    return { ...normalized, cached: false };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  getProviderStatus,
  parsePlaidTransactions,
  parseSetuFiTransactions,
  listConsents,
  linkPlaidSandbox,
  createConsent,
  syncConsentStatus,
  fetchTransactionsAndPreview,
  processSetuWebhook,
  lookupIfscDetails,
};
