const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const mongoose = require("mongoose");

process.env.JWT_SECRET = "test_stage1_security_audit_secret_32_chars_min";
process.env.MONGO_URL = "";
process.env.DISABLE_RATE_LIMIT = "true";

const app = require("../index");
const { createRateLimiters } = require("../middleware/securityMiddleware");
const { sanitizeAuditMetadata } = require("../services/auditService");
const { AuditLogModel } = require("../model/AuditLogModel");
const { RefreshTokenModel } = require("../model/RefreshTokenModel");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");

const ISOLATED_DB_NAME = `arthsphere_stage1_security_${Date.now()}_${Math.floor(
  Math.random() * 10000
)}`;
const LOCAL_MONGO_URI = `mongodb://127.0.0.1:27017/${ISOLATED_DB_NAME}`;

let server;
let baseUrl;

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

  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }

  return {
    status: response.status,
    headers: response.headers,
    data,
  };
}

describe("Stage 1: Security Hardening, Refresh Tokens, Audit Logs & Team RBAC", () => {
  let ownerToken;
  let ownerRefreshToken;
  let ownerBusinessId;
  let memberUserToken;
  let memberRecordId;

  before(async () => {
    await mongoose.connect(LOCAL_MONGO_URI);
    await Promise.all([
      UserModel.init(),
      BusinessModel.init(),
      BusinessMembershipModel.init(),
      AuditLogModel.init(),
      RefreshTokenModel.init(),
    ]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
    delete process.env.DISABLE_RATE_LIMIT;
    delete process.env.ENABLE_LEGACY_TRADING_ROUTES;
  });

  describe("1. Security Headers, Health Diagnostics & NoSQL Operator Guard", () => {
    it("should include Helmet security headers and report DB diagnostics on /api/health", async () => {
      const res = await apiRequest("/api/health");
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.data.status, "ok");
      assert.equal(res.data.database.connected, true);
      assert.equal(typeof res.data.database.transactionsSupported, "boolean");
    });

    it("should reject MongoDB $-operator keys in body and query string with 400 UNSAFE_REQUEST_KEY", async () => {
      const bodyInjection = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email: { $ne: "" }, password: "password123" },
      });
      assert.equal(bodyInjection.status, 400);
      assert.equal(bodyInjection.data.error.code, "UNSAFE_REQUEST_KEY");

      const queryInjection = await apiRequest("/api/customers?search[$gt]=a");
      assert.equal(queryInjection.status, 400);
      assert.equal(queryInjection.data.error.code, "UNSAFE_REQUEST_KEY");
    });

    it("should redact sensitive credential keys from audit metadata", () => {
      const cleaned = sanitizeAuditMetadata({
        name: "Acme",
        password: "secret",
        nested: { refreshToken: "abc", ok: 42 },
      });
      assert.equal(cleaned.name, "Acme");
      assert.equal(cleaned.password, "[REDACTED]");
      assert.equal(cleaned.nested.refreshToken, "[REDACTED]");
      assert.equal(cleaned.nested.ok, 42);
    });
  });

  describe("2. Atomic Registration, Refresh Token Rotation, Reuse Detection & Logout", () => {
    it("should register owner + business atomically, set HttpOnly cookie, and record USER_REGISTERED audit log", async () => {
      const res = await apiRequest("/api/auth/register", {
        method: "POST",
        body: {
          name: "Aarav Mehta",
          email: "aarav@arthsphere.in",
          password: "StrongPassword123!",
          businessName: "Mehta Textiles Pvt Ltd",
        },
      });

      assert.equal(res.status, 201);
      assert.ok(res.data.token);
      assert.ok(res.data.refreshToken);
      assert.equal(res.data.business.role, "OWNER");

      const setCookie = res.headers.get("set-cookie") || "";
      assert.ok(setCookie.includes("arthsphere_refresh_token="));
      assert.ok(setCookie.toLowerCase().includes("httponly"));

      ownerToken = res.data.token;
      ownerRefreshToken = res.data.refreshToken;
      ownerBusinessId = res.data.business.id;

      const auditRes = await apiRequest("/api/audit-logs", {
        token: ownerToken,
        businessId: ownerBusinessId,
      });
      assert.equal(auditRes.status, 200);
      assert.ok(
        auditRes.data.items.some((e) => e.action === "USER_REGISTERED"),
        "Audit log must contain USER_REGISTERED"
      );
    });

    it("should rotate refresh tokens and revoke the entire family if a rotated token is replayed", async () => {
      const rotate1 = await apiRequest("/api/auth/refresh", {
        method: "POST",
        body: { refreshToken: ownerRefreshToken },
      });
      assert.equal(rotate1.status, 200);
      assert.ok(rotate1.data.token);
      assert.ok(rotate1.data.refreshToken);
      assert.notEqual(rotate1.data.refreshToken, ownerRefreshToken);

      const newRefreshToken = rotate1.data.refreshToken;

      // Replay the old (already rotated) refresh token -> reuse attack detection
      const replay = await apiRequest("/api/auth/refresh", {
        method: "POST",
        body: { refreshToken: ownerRefreshToken },
      });
      assert.equal(replay.status, 401);
      assert.equal(replay.data.error.code, "REFRESH_TOKEN_REUSED");

      // Because the entire family was revoked, the newer token must also fail
      const afterFamilyRevoke = await apiRequest("/api/auth/refresh", {
        method: "POST",
        body: { refreshToken: newRefreshToken },
      });
      assert.equal(afterFamilyRevoke.status, 401);
      assert.equal(afterFamilyRevoke.data.error.code, "REFRESH_TOKEN_REUSED");
    });

    it("should login and revoke refresh token on logout", async () => {
      const loginRes = await apiRequest("/api/auth/login", {
        method: "POST",
        body: {
          email: "aarav@arthsphere.in",
          password: "StrongPassword123!",
        },
      });
      assert.equal(loginRes.status, 200);
      assert.ok(loginRes.data.refreshToken);

      const logoutRes = await apiRequest("/api/auth/logout", {
        method: "POST",
        body: { refreshToken: loginRes.data.refreshToken },
      });
      assert.equal(logoutRes.status, 200);

      const refreshAfterLogout = await apiRequest("/api/auth/refresh", {
        method: "POST",
        body: { refreshToken: loginRes.data.refreshToken },
      });
      assert.equal(refreshAfterLogout.status, 401);
    });
  });

  describe("3. Team RBAC Management & Audit Log Access Control", () => {
    it("should allow OWNER to invite a registered user, update role, and enforce RBAC on audit logs", async () => {
      const secondReg = await apiRequest("/api/auth/register", {
        method: "POST",
        body: {
          name: "Neha Kapoor",
          email: "neha@arthsphere.in",
          password: "StrongPassword123!",
          businessName: "Kapoor Exports",
        },
      });
      assert.equal(secondReg.status, 201);
      memberUserToken = secondReg.data.token;

      // Owner invites Neha as MEMBER
      const inviteRes = await apiRequest("/api/businesses/members/invite", {
        method: "POST",
        token: ownerToken,
        businessId: ownerBusinessId,
        body: { email: "neha@arthsphere.in", role: "MEMBER" },
      });
      assert.equal(inviteRes.status, 201);
      assert.equal(inviteRes.data.member.role, "MEMBER");
      memberRecordId = inviteRes.data.member.id;

      // MEMBER cannot view audit logs (restricted to OWNER and ADMIN)
      const memberAuditRes = await apiRequest("/api/audit-logs", {
        token: memberUserToken,
        businessId: ownerBusinessId,
      });
      assert.equal(memberAuditRes.status, 403);
      assert.equal(memberAuditRes.data.error.code, "INSUFFICIENT_ROLE_PERMISSIONS");

      // OWNER promotes Neha to ADMIN
      const promoteRes = await apiRequest(
        `/api/businesses/members/${memberRecordId}`,
        {
          method: "PATCH",
          token: ownerToken,
          businessId: ownerBusinessId,
          body: { role: "ADMIN" },
        }
      );
      assert.equal(promoteRes.status, 200);
      assert.equal(promoteRes.data.member.role, "ADMIN");

      // ADMIN can now read audit logs
      const adminAuditRes = await apiRequest("/api/audit-logs", {
        token: memberUserToken,
        businessId: ownerBusinessId,
      });
      assert.equal(adminAuditRes.status, 200);
      assert.ok(
        adminAuditRes.data.items.some((e) => e.action === "MEMBER_ROLE_UPDATED")
      );

      // Protect sole OWNER from removal
      const listRes = await apiRequest("/api/businesses/members", {
        token: ownerToken,
        businessId: ownerBusinessId,
      });
      const ownerMember = listRes.data.items.find((m) => m.role === "OWNER");
      const removeOwnerRes = await apiRequest(
        `/api/businesses/members/${ownerMember.id}`,
        {
          method: "DELETE",
          token: ownerToken,
          businessId: ownerBusinessId,
        }
      );
      assert.equal(removeOwnerRes.status, 400);
      assert.equal(removeOwnerRes.data.error.code, "LAST_OWNER_CANNOT_BE_REMOVED");
    });
  });

  describe("4. Customer Mutation Audit Trail & Legacy /newOrder Protection", () => {
    it("should log CUSTOMER_CREATED and CUSTOMER_DELETED audit entries", async () => {
      const createRes = await apiRequest("/api/customers", {
        method: "POST",
        token: ownerToken,
        businessId: ownerBusinessId,
        body: { name: "Audit Trail Customer", gstin: "27AAPFU0939F1ZV" },
      });
      assert.equal(createRes.status, 201);

      const delRes = await apiRequest(
        `/api/customers/${createRes.data.customer._id}`,
        {
          method: "DELETE",
          token: ownerToken,
          businessId: ownerBusinessId,
        }
      );
      assert.equal(delRes.status, 200);

      const auditRes = await apiRequest("/api/audit-logs?entityType=Customer", {
        token: ownerToken,
        businessId: ownerBusinessId,
      });
      assert.equal(auditRes.status, 200);
      const actions = auditRes.data.items.map((i) => i.action);
      assert.ok(actions.includes("CUSTOMER_CREATED"));
      assert.ok(actions.includes("CUSTOMER_DELETED"));
    });

    it("should reject unauthenticated POST /newOrder, validate payload when authenticated, and respect ENABLE_LEGACY_TRADING_ROUTES=false", async () => {
      const unauthOrder = await apiRequest("/newOrder", {
        method: "POST",
        body: { name: "INFY", qty: 1, price: 1500, mode: "BUY" },
      });
      assert.equal(unauthOrder.status, 401);
      assert.equal(unauthOrder.data.error.code, "AUTH_REQUIRED");

      const invalidOrder = await apiRequest("/newOrder", {
        method: "POST",
        token: ownerToken,
        businessId: ownerBusinessId,
        body: { name: "INFY", qty: -5, price: 1500, mode: "BUY" },
      });
      assert.equal(invalidOrder.status, 400);
      assert.equal(invalidOrder.data.error.code, "VALIDATION_FAILED");

      const validOrder = await apiRequest("/newOrder", {
        method: "POST",
        token: ownerToken,
        businessId: ownerBusinessId,
        body: { name: "INFY", qty: 2, price: 1500, mode: "BUY" },
      });
      assert.equal(validOrder.status, 201);

      process.env.ENABLE_LEGACY_TRADING_ROUTES = "false";
      const disabledRes = await apiRequest("/allHoldings");
      assert.equal(disabledRes.status, 404);
      delete process.env.ENABLE_LEGACY_TRADING_ROUTES;
    });
  });

  describe("5. Auth Rate Limiter Enforcement", () => {
    it("should return 429 RATE_LIMIT_EXCEEDED once authMax threshold is crossed", async () => {
      const prevDisable = process.env.DISABLE_RATE_LIMIT;
      delete process.env.DISABLE_RATE_LIMIT;

      const miniApp = express();
      const { authRateLimiter } = createRateLimiters({ authMax: 2, apiMax: 10 });
      miniApp.post("/login", authRateLimiter, (req, res) =>
        res.status(200).json({ ok: true })
      );

      const miniServer = http.createServer(miniApp);
      await new Promise((resolve) => miniServer.listen(0, "127.0.0.1", resolve));
      const port = miniServer.address().port;

      try {
        const r1 = await fetch(`http://127.0.0.1:${port}/login`, { method: "POST" });
        const r2 = await fetch(`http://127.0.0.1:${port}/login`, { method: "POST" });
        const r3 = await fetch(`http://127.0.0.1:${port}/login`, { method: "POST" });
        assert.equal(r1.status, 200);
        assert.equal(r2.status, 200);
        assert.equal(r3.status, 429);
        const body = await r3.json();
        assert.equal(body.error.code, "RATE_LIMIT_EXCEEDED");
      } finally {
        await new Promise((resolve) => miniServer.close(resolve));
        process.env.DISABLE_RATE_LIMIT = prevDisable;
      }
    });
  });
});
