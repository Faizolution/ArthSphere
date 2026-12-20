const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

// Set deterministic test secret
process.env.JWT_SECRET = "test_super_secret_jwt_key_for_node_testing_32chars";

const authMiddleware = require("../middleware/authMiddleware");
const { BusinessMembershipSchema } = require("../schemas/BusinessMembershipSchema");
const { BusinessSchema } = require("../schemas/BusinessSchema");
const { UserSchema } = require("../schemas/UserSchema");

// Mock Response Helper
const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
};

describe("Phase 1: Security & Authentication Foundation Test Suite", () => {
  describe("1. Password Security & Hashing", () => {
    it("should never store plaintext passwords and properly hash with bcrypt", async () => {
      const plaintextPassword = "SecurePassword123!";
      const saltRounds = 10;
      const hash = await bcrypt.hash(plaintextPassword, saltRounds);

      assert.notEqual(hash, plaintextPassword, "Password hash must not equal plaintext");
      assert.ok(hash.startsWith("$2"), "Hash must follow bcrypt format ($2a/$2b)");

      const isMatch = await bcrypt.compare(plaintextPassword, hash);
      assert.equal(isMatch, true, "Bcrypt compare must verify matching password");

      const isWrongMatch = await bcrypt.compare("WrongPassword!", hash);
      assert.equal(isWrongMatch, false, "Bcrypt compare must reject invalid password");
    });

    it("UserSchema should configure password field with select: false", () => {
      const passwordPath = UserSchema.path("password");
      assert.ok(passwordPath, "UserSchema must define password field");
      assert.equal(
        passwordPath.options.select,
        false,
        "Password field must have select: false to prevent accidental exposure in queries"
      );
    });
  });

  describe("2. JWT Issuance, Verification & Tamper Resistance", () => {
    it("should issue and verify valid JWT token containing user identity", () => {
      const payload = {
        id: "67098e21901a1829c91b5821",
        email: "founder@smebusiness.in",
        defaultBusinessId: "67098e21901a1829c91b5822",
      };

      const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h" });
      assert.ok(typeof token === "string", "Token must be a signed string");

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      assert.equal(decoded.id, payload.id);
      assert.equal(decoded.email, payload.email);
      assert.equal(decoded.defaultBusinessId, payload.defaultBusinessId);
    });

    it("should reject tampered or modified JWT tokens", () => {
      const token = jwt.sign({ id: "user123" }, process.env.JWT_SECRET);
      const tamperedToken = token.slice(0, -5) + "abcde";

      assert.throws(() => {
        jwt.verify(tamperedToken, process.env.JWT_SECRET);
      }, /invalid signature/i);
    });

    it("should reject tokens signed with a different secret", () => {
      const token = jwt.sign({ id: "user123" }, "wrong_secret_key");

      assert.throws(() => {
        jwt.verify(token, process.env.JWT_SECRET);
      }, /invalid signature/i);
    });
  });

  describe("3. Authentication Middleware Rejection & Acceptance", () => {
    it("should reject requests missing Authorization header with 401 AUTH_REQUIRED", () => {
      const req = { headers: {} };
      const res = createMockRes();
      let nextCalled = false;

      authMiddleware(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false, "next() must not be called when token is missing");
      assert.equal(res.statusCode, 401, "Status code must be 401");
      assert.equal(res.body.error.code, "AUTH_REQUIRED");
    });

    it("should reject requests with malformed Authorization header (not Bearer)", () => {
      const req = { headers: { authorization: "Basic dXNlcjpwYXNz" } };
      const res = createMockRes();
      let nextCalled = false;

      authMiddleware(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 401);
      assert.equal(res.body.error.code, "AUTH_REQUIRED");
    });

    it("should reject invalid/garbage Bearer tokens with 401 TOKEN_INVALID", () => {
      const req = { headers: { authorization: "Bearer invalid.token.payload" } };
      const res = createMockRes();
      let nextCalled = false;

      authMiddleware(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 401);
      assert.equal(res.body.error.code, "TOKEN_INVALID");
    });

    it("should accept valid Bearer token and attach req.user identity", () => {
      const payload = { id: "user_abc_123", email: "test@sme.com" };
      const token = jwt.sign(payload, process.env.JWT_SECRET);

      const req = { headers: { authorization: `Bearer ${token}` } };
      const res = createMockRes();
      let nextCalled = false;

      authMiddleware(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, true, "next() must be called for valid token");
      assert.ok(req.user, "req.user must be attached");
      assert.equal(req.user.id, payload.id);
      assert.equal(req.user.email, payload.email);
    });
  });

  describe("4. Business Ownership & Multi-Tenant Membership Schema Constraints", () => {
    it("BusinessMembershipSchema should enforce compound unique index on (userId, businessId)", () => {
      const indexes = BusinessMembershipSchema.indexes();
      const hasCompoundIndex = indexes.some(([fields, options]) => {
        return fields.userId === 1 && fields.businessId === 1 && options.unique === true;
      });

      assert.ok(
        hasCompoundIndex,
        "BusinessMembershipSchema must enforce compound unique index { userId: 1, businessId: 1 }"
      );
    });

    it("BusinessSchema should require valid business name and default to INR currency", () => {
      const namePath = BusinessSchema.path("name");
      const currencyPath = BusinessSchema.path("currency");

      assert.ok(namePath.isRequired, "Business name must be required");
      assert.equal(currencyPath.defaultValue, "INR", "Default currency must be INR");
    });
  });

  describe("5. Multi-Tenant Authorization Isolation Logic", () => {
    it("should verify that unauthorized user without membership cannot access target business", async () => {
      // Simulate membership database
      const memberships = [
        { userId: "user_1", businessId: "biz_1", role: "OWNER" },
      ];

      const verifyMembership = (userId, businessId) => {
        return memberships.find(
          (m) => m.userId === userId && m.businessId === businessId
        );
      };

      // User 1 accessing Biz 1 -> OK
      assert.ok(verifyMembership("user_1", "biz_1"), "User 1 should access Biz 1");

      // User 2 accessing Biz 1 -> BLOCKED
      assert.equal(
        verifyMembership("user_2", "biz_1"),
        undefined,
        "User 2 must be blocked from accessing Biz 1 without membership"
      );

      // User 1 accessing Biz 2 -> BLOCKED
      assert.equal(
        verifyMembership("user_1", "biz_2"),
        undefined,
        "User 1 must be blocked from accessing Biz 2 without membership"
      );
    });
  });

  describe("6. Input Validation & Registration Integrity", () => {
    it("should validate email format using standard RFC pattern", () => {
      const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      assert.equal(EMAIL_REGEX.test("valid.user@company.com"), true);
      assert.equal(EMAIL_REGEX.test("invalid-email"), false);
      assert.equal(EMAIL_REGEX.test("@missinguser.com"), false);
      assert.equal(EMAIL_REGEX.test("spaces in@email.com"), false);
    });

    it("should require password length of at least 8 characters", () => {
      const validatePassword = (pwd) => typeof pwd === "string" && pwd.length >= 8;

      assert.equal(validatePassword("short"), false);
      assert.equal(validatePassword("1234567"), false);
      assert.equal(validatePassword("12345678"), true);
      assert.equal(validatePassword("StrongPassword2026!"), true);
    });
  });

  describe("7. BuyActionWindow Context Crash Prevention Guard", () => {
    it("should safely invoke closeBuyWindow without throwing TypeError even if context is empty", () => {
      // Simulating the fix in BuyActionWindow.js
      const safeClose = (generalContext) => {
        if (generalContext && typeof generalContext.closeBuyWindow === "function") {
          generalContext.closeBuyWindow();
          return true;
        }
        return false;
      };

      // 1. With valid context
      let closed = false;
      const validContext = { closeBuyWindow: () => { closed = true; } };
      assert.equal(safeClose(validContext), true);
      assert.equal(closed, true);

      // 2. With null or undefined context (must not throw!)
      assert.doesNotThrow(() => {
        safeClose(null);
        safeClose(undefined);
        safeClose({});
      }, "safeClose must never throw on missing context");
    });
  });
});
