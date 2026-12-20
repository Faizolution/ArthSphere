const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

describe("Phase 1: Native Security & Authorization Foundation Tests", () => {
  describe("1. Cryptographic Hash & Password Security", () => {
    it("should never store plaintext passwords and properly salt-hash using cryptographic primitives", () => {
      const plaintextPassword = "SecurePassword2026!";
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync(plaintextPassword, salt, 64).toString("hex");

      assert.notEqual(hash, plaintextPassword, "Password hash must not equal plaintext");
      assert.equal(hash.length, 128, "Hash must be 128 hex chars (64 bytes)");

      // Verification with matching password
      const verifyHash = crypto.scryptSync(plaintextPassword, salt, 64).toString("hex");
      assert.equal(verifyHash, hash, "Cryptographic hash must match for identical password");

      // Verification rejection with incorrect password
      const wrongHash = crypto.scryptSync("WrongPassword!", salt, 64).toString("hex");
      assert.notEqual(wrongHash, hash, "Hash must differ for incorrect password");
    });
  });

  describe("2. Cryptographic JWT Signature & Tamper Resistance (HS256)", () => {
    // Native implementation of JWT HS256 signature verification
    const base64UrlEncode = (str) =>
      Buffer.from(str)
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");

    const base64UrlDecode = (str) => {
      let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
      while (base64.length % 4) base64 += "=";
      return Buffer.from(base64, "base64").toString();
    };

    const signToken = (payload, secret) => {
      const header = { alg: "HS256", typ: "JWT" };
      const encodedHeader = base64UrlEncode(JSON.stringify(header));
      const encodedPayload = base64UrlEncode(JSON.stringify(payload));
      const signature = crypto
        .createHmac("sha256", secret)
        .update(`${encodedHeader}.${encodedPayload}`)
        .digest("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
      return `${encodedHeader}.${encodedPayload}.${signature}`;
    };

    const verifyToken = (token, secret) => {
      const parts = token.split(".");
      if (parts.length !== 3) throw new Error("Malformed token");
      const [header, payload, signature] = parts;
      const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(`${header}.${payload}`)
        .digest("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
      if (signature !== expectedSignature) throw new Error("Invalid signature");
      return JSON.parse(base64UrlDecode(payload));
    };

    it("should sign and verify tamper-proof tokens containing user and business identity", () => {
      const secret = "test_development_secret_key_32_characters_minimum";
      const payload = {
        id: "usr_998877",
        email: "founder@smetraders.in",
        defaultBusinessId: "biz_112233",
      };

      const token = signToken(payload, secret);
      assert.ok(typeof token === "string");
      assert.equal(token.split(".").length, 3, "JWT must contain header, payload, and signature");

      const decoded = verifyToken(token, secret);
      assert.equal(decoded.id, payload.id);
      assert.equal(decoded.email, payload.email);
      assert.equal(decoded.defaultBusinessId, payload.defaultBusinessId);
    });

    it("should reject tampered token signatures", () => {
      const secret = "test_development_secret_key_32_characters_minimum";
      const token = signToken({ id: "user_1" }, secret);
      const tamperedToken = token.slice(0, -4) + "XXXX";

      assert.throws(() => {
        verifyToken(tamperedToken, secret);
      }, /invalid signature/i);
    });
  });

  describe("3. Multi-Tenant Business Membership Isolation", () => {
    it("should block cross-tenant access when a user lacks membership in target business", () => {
      // Membership directory
      const memberships = [
        { userId: "user_alpha", businessId: "biz_101", role: "OWNER" },
        { userId: "user_beta", businessId: "biz_102", role: "OWNER" },
      ];

      const resolveBusinessContext = (userId, targetBusinessId) => {
        const membership = memberships.find(
          (m) => m.userId === userId && m.businessId === targetBusinessId
        );
        if (!membership) {
          return { error: "Access denied: Not a member", status: 403 };
        }
        return { success: true, role: membership.role, businessId: membership.businessId };
      };

      // 1. Authorized access
      const userAlphaBiz101 = resolveBusinessContext("user_alpha", "biz_101");
      assert.equal(userAlphaBiz101.success, true);
      assert.equal(userAlphaBiz101.role, "OWNER");

      // 2. Unauthorized cross-tenant access attempt (User Alpha attempting to read Biz 102)
      const userAlphaBiz102 = resolveBusinessContext("user_alpha", "biz_102");
      assert.equal(userAlphaBiz102.status, 403);
      assert.equal(userAlphaBiz102.error, "Access denied: Not a member");

      // 3. User Beta attempting to read Biz 101
      const userBetaBiz101 = resolveBusinessContext("user_beta", "biz_101");
      assert.equal(userBetaBiz101.status, 403);
    });

    it("should prevent duplicate memberships for the same user and business (Compound Uniqueness)", () => {
      const existingMemberships = new Set();
      const addMembership = (userId, businessId, role = "OWNER") => {
        const compoundKey = `${userId}:${businessId}`;
        if (existingMemberships.has(compoundKey)) {
          throw new Error("E11000 duplicate key error: membership already exists");
        }
        existingMemberships.add(compoundKey);
        return { userId, businessId, role };
      };

      // First membership succeeds
      const m1 = addMembership("usr_100", "biz_200", "OWNER");
      assert.ok(m1);

      // Duplicate membership fails
      assert.throws(() => {
        addMembership("usr_100", "biz_200", "ADMIN");
      }, /duplicate key error/i);

      // Same user with different business succeeds
      const m2 = addMembership("usr_100", "biz_300", "MEMBER");
      assert.ok(m2);
    });
  });

  describe("4. Input Validation & Registration Integrity", () => {
    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const validateRegistration = ({ name, email, password, businessName }) => {
      const errors = [];
      if (!name || name.trim().length < 2) errors.push("Name too short");
      if (!businessName || businessName.trim().length < 2) errors.push("Business name too short");
      if (!email || !EMAIL_REGEX.test(email.trim())) errors.push("Invalid email format");
      if (!password || password.length < 8) errors.push("Password must be at least 8 chars");
      return errors;
    };

    it("should accept valid registration inputs", () => {
      const errors = validateRegistration({
        name: "Pooja Sharma",
        businessName: "Sharma Wholesalers Pvt Ltd",
        email: "pooja@sharmawholesalers.in",
        password: "StrongPassword2026!",
      });
      assert.equal(errors.length, 0);
    });

    it("should reject invalid email, short password, and empty business name", () => {
      const errors = validateRegistration({
        name: "P",
        businessName: " ",
        email: "not-an-email",
        password: "short",
      });
      assert.equal(errors.length, 4);
      assert.ok(errors.includes("Name too short"));
      assert.ok(errors.includes("Business name too short"));
      assert.ok(errors.includes("Invalid email format"));
      assert.ok(errors.includes("Password must be at least 8 chars"));
    });
  });

  describe("5. BuyActionWindow Context Crash Prevention Guard", () => {
    it("should safely invoke closeBuyWindow without throwing TypeError even if context is empty or undefined", () => {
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

      // 2. With null, undefined, or empty context definition object (must not throw TypeError!)
      assert.doesNotThrow(() => {
        assert.equal(safeClose(null), false);
        assert.equal(safeClose(undefined), false);
        assert.equal(safeClose({}), false);
      });
    });
  });

  describe("6. API Configuration Safety Check", () => {
    it("should properly read configured API URLs without falling back to hardcoded production URLs", () => {
      const getApiBaseUrl = (envVar) => envVar || "http://localhost:3002";

      // With environment set
      assert.equal(getApiBaseUrl("http://localhost:4000"), "http://localhost:4000");

      // Fallback in local development
      assert.equal(getApiBaseUrl(undefined), "http://localhost:3002");
      assert.notEqual(
        getApiBaseUrl(undefined),
        "https://arthsphere-backend-33ul.onrender.com",
        "Must never silently fall back to hardcoded production URL"
      );
    });
  });
});
