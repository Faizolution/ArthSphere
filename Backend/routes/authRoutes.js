const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const {
  BusinessMembershipModel,
} = require("../model/BusinessMembershipModel");
const { RefreshTokenModel } = require("../model/RefreshTokenModel");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const { validateBody } = require("../middleware/securityMiddleware");
const {
  checkTransactionSupport,
  executeInTransaction,
} = require("../utils/transactionManager");
const {
  recordAuditEvent,
  extractRequestMeta,
} = require("../services/auditService");
const { ServiceError } = require("../utils/ServiceError");

const router = express.Router();

const REFRESH_COOKIE_NAME = "arthsphere_refresh_token";
const REFRESH_TTL_DAYS = 30;
const ACCESS_TOKEN_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

const registerSchema = z.object({
  name: z
    .string({ required_error: "Full name is required (minimum 2 characters)." })
    .trim()
    .min(2, "Full name is required (minimum 2 characters).")
    .max(100, "Full name cannot exceed 100 characters."),
  email: z
    .string({ required_error: "A valid email address is required." })
    .trim()
    .toLowerCase()
    .email("A valid email address is required."),
  password: z
    .string({ required_error: "Password must be at least 8 characters long." })
    .min(8, "Password must be at least 8 characters long.")
    .max(128, "Password cannot exceed 128 characters."),
  businessName: z.string().trim().max(100).optional(),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: "Both email and password are required." })
    .trim()
    .toLowerCase()
    .min(1, "Both email and password are required."),
  password: z
    .string({ required_error: "Both email and password are required." })
    .min(1, "Both email and password are required."),
});

const refreshSchema = z.object({
  refreshToken: z.string().trim().optional(),
});

const logoutSchema = z.object({
  refreshToken: z.string().trim().optional(),
  allSessions: z.boolean().optional(),
});

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

function parseRefreshCookie(req) {
  const cookieHeader = req.headers?.cookie;
  if (!cookieHeader || typeof cookieHeader !== "string") return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === REFRESH_COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

function setRefreshCookie(res, rawToken) {
  if (typeof res.cookie !== "function") return;
  res.cookie(REFRESH_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth",
    maxAge: REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  if (typeof res.clearCookie !== "function") return;
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth",
  });
}

function signAccessToken({ user, defaultBusinessId }) {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT_SECRET environment variable is not defined");
  }
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
      defaultBusinessId: defaultBusinessId || null,
    },
    jwtSecret,
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
  );
}

async function issueRefreshToken({
  userId,
  familyId = null,
  req = null,
  session = null,
}) {
  const rawToken = crypto.randomBytes(48).toString("hex");
  const tokenHash = hashToken(rawToken);
  const { ipAddress, userAgent } = extractRequestMeta(req);
  const expiresAt = new Date(
    Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  const doc = new RefreshTokenModel({
    userId,
    tokenHash,
    familyId: familyId || crypto.randomUUID(),
    expiresAt,
    ipAddress,
    userAgent,
  });

  await doc.save(session ? { session } : undefined);
  return { rawToken, tokenHash, doc };
}

/**
 * Provisions User + Business + OWNER BusinessMembership atomically using a
 * MongoDB transaction when supported, or deterministic compensating cleanup on
 * standalone mongod deployments.
 */
async function provisionUserAndBusiness({
  name,
  email,
  hashedPassword,
  businessTitle,
}) {
  const txSupport = await checkTransactionSupport();

  if (txSupport.supported) {
    return executeInTransaction(async (session) => {
      const [user] = await UserModel.create(
        [{ name, email, password: hashedPassword }],
        { session }
      );
      const [business] = await BusinessModel.create(
        [
          {
            name: businessTitle,
            currency: "INR",
            monetaryUnit: "PAISE",
            openingCashBalance: 0,
            safetyThreshold: 5000000,
          },
        ],
        { session }
      );
      const [membership] = await BusinessMembershipModel.create(
        [{ userId: user._id, businessId: business._id, role: "OWNER" }],
        { session }
      );
      return { user, business, membership };
    });
  }

  let createdUser = null;
  let createdBusiness = null;
  try {
    createdUser = await UserModel.create({
      name,
      email,
      password: hashedPassword,
    });
    createdBusiness = await BusinessModel.create({
      name: businessTitle,
      currency: "INR",
      monetaryUnit: "PAISE",
      openingCashBalance: 0,
      safetyThreshold: 5000000,
    });
    const membership = await BusinessMembershipModel.create({
      userId: createdUser._id,
      businessId: createdBusiness._id,
      role: "OWNER",
    });
    return { user: createdUser, business: createdBusiness, membership };
  } catch (err) {
    if (createdBusiness) {
      await BusinessModel.deleteOne({ _id: createdBusiness._id }).catch(() => {});
    }
    if (createdUser) {
      await UserModel.deleteOne({ _id: createdUser._id }).catch(() => {});
    }
    throw err;
  }
}

/**
 * POST /api/auth/register
 * Registers a new user, provisions an initial Business organization atomically,
 * establishes OWNER membership, and issues JWT + rotating refresh token.
 */
router.post("/register", validateBody(registerSchema), async (req, res, next) => {
  try {
    const { name, email, password, businessName } = req.body;

    const businessTitle =
      businessName && businessName.trim()
        ? businessName.trim()
        : `${name}'s Business`;

    const existingUser = await UserModel.findOne({ email });
    if (existingUser) {
      throw new ServiceError(
        "An account with this email address already exists.",
        "USER_EXISTS",
        400,
        { field: "email" }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const { user, business, membership } = await provisionUserAndBusiness({
      name,
      email,
      hashedPassword,
      businessTitle,
    });

    const token = signAccessToken({
      user,
      defaultBusinessId: business._id,
    });
    const { rawToken: refreshToken } = await issueRefreshToken({
      userId: user._id,
      req,
    });
    setRefreshCookie(res, refreshToken);

    await recordAuditEvent({
      businessId: business._id,
      actorUserId: user._id,
      actorEmail: user.email,
      action: "USER_REGISTERED",
      entityType: "User",
      entityId: user._id,
      metadata: {
        businessId: String(business._id),
        businessName: business.name,
        role: membership.role,
      },
      req,
    });

    return res.status(201).json({
      message: "User and business registered successfully.",
      token,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
      business: {
        id: business._id,
        name: business.name,
        currency: business.currency,
        role: membership.role,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/login
 * Verifies credentials, retrieves user memberships, and issues JWT + refresh token.
 */
router.post("/login", validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await UserModel.findOne({ email }).select("+password");
    if (!user) {
      await recordAuditEvent({
        actorEmail: email,
        action: "USER_LOGIN_FAILED",
        entityType: "User",
        metadata: { reason: "USER_NOT_FOUND" },
        req,
      });
      throw new ServiceError(
        "Invalid email or password credentials.",
        "INVALID_CREDENTIALS",
        401
      );
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      await recordAuditEvent({
        actorUserId: user._id,
        actorEmail: user.email,
        action: "USER_LOGIN_FAILED",
        entityType: "User",
        entityId: user._id,
        metadata: { reason: "INVALID_PASSWORD" },
        req,
      });
      throw new ServiceError(
        "Invalid email or password credentials.",
        "INVALID_CREDENTIALS",
        401
      );
    }

    const memberships = await BusinessMembershipModel.find({
      userId: user._id,
    }).populate("businessId");

    const activeMemberships = memberships.filter((m) => m.businessId);
    const primaryMembership = activeMemberships[0] || null;
    const defaultBusinessId = primaryMembership
      ? primaryMembership.businessId._id
      : null;

    const token = signAccessToken({ user, defaultBusinessId });
    const { rawToken: refreshToken } = await issueRefreshToken({
      userId: user._id,
      req,
    });
    setRefreshCookie(res, refreshToken);

    await recordAuditEvent({
      businessId: defaultBusinessId,
      actorUserId: user._id,
      actorEmail: user.email,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: user._id,
      metadata: { businessCount: activeMemberships.length },
      req,
    });

    return res.status(200).json({
      message: "Authentication successful.",
      token,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
      businesses: activeMemberships.map((m) => ({
        id: m.businessId._id,
        name: m.businessId.name,
        currency: m.businessId.currency,
        safetyThreshold: m.businessId.safetyThreshold,
        role: m.role,
      })),
      currentBusinessId: defaultBusinessId,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/refresh
 * Rotates a valid refresh token and detects token-reuse attacks by revoking the token family.
 */
router.post("/refresh", validateBody(refreshSchema), async (req, res, next) => {
  try {
    const rawRefreshToken =
      req.body.refreshToken || parseRefreshCookie(req);

    if (!rawRefreshToken) {
      throw new ServiceError(
        "Refresh token is required.",
        "REFRESH_TOKEN_MISSING",
        401
      );
    }

    const tokenHash = hashToken(rawRefreshToken);
    const storedToken = await RefreshTokenModel.findOne({ tokenHash });

    if (!storedToken) {
      throw new ServiceError(
        "Invalid refresh token.",
        "REFRESH_TOKEN_INVALID",
        401
      );
    }

    if (storedToken.revokedAt) {
      // Reuse detection: revoke all tokens in this family immediately
      await RefreshTokenModel.updateMany(
        { familyId: storedToken.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      clearRefreshCookie(res);
      throw new ServiceError(
        "Refresh token reuse detected. Session family revoked.",
        "REFRESH_TOKEN_REUSED",
        401
      );
    }

    if (storedToken.expiresAt.getTime() <= Date.now()) {
      storedToken.revokedAt = new Date();
      await storedToken.save();
      clearRefreshCookie(res);
      throw new ServiceError(
        "Refresh token has expired. Please log in again.",
        "REFRESH_TOKEN_EXPIRED",
        401
      );
    }

    const user = await UserModel.findById(storedToken.userId);
    if (!user) {
      throw new ServiceError(
        "Authenticated user record not found.",
        "USER_NOT_FOUND",
        404
      );
    }

    const memberships = await BusinessMembershipModel.find({
      userId: user._id,
    }).populate("businessId");
    const activeMemberships = memberships.filter((m) => m.businessId);
    const defaultBusinessId = activeMemberships[0]
      ? activeMemberships[0].businessId._id
      : null;

    const { rawToken: nextRefreshToken, tokenHash: nextHash } =
      await issueRefreshToken({
        userId: user._id,
        familyId: storedToken.familyId,
        req,
      });

    storedToken.revokedAt = new Date();
    storedToken.replacedByHash = nextHash;
    await storedToken.save();

    const token = signAccessToken({ user, defaultBusinessId });
    setRefreshCookie(res, nextRefreshToken);

    await recordAuditEvent({
      businessId: defaultBusinessId,
      actorUserId: user._id,
      actorEmail: user.email,
      action: "TOKEN_REFRESHED",
      entityType: "RefreshToken",
      entityId: storedToken._id,
      req,
    });

    return res.status(200).json({
      message: "Session refreshed successfully.",
      token,
      refreshToken: nextRefreshToken,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/logout
 * Revokes the active refresh token (or all user refresh tokens if allSessions=true).
 */
router.post("/logout", validateBody(logoutSchema), async (req, res, next) => {
  try {
    const rawRefreshToken =
      req.body.refreshToken || parseRefreshCookie(req);

    let actorUserId = null;
    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      const tokenDoc = await RefreshTokenModel.findOne({ tokenHash });
      if (tokenDoc) {
        actorUserId = tokenDoc.userId;
        if (req.body.allSessions) {
          await RefreshTokenModel.updateMany(
            { userId: tokenDoc.userId, revokedAt: null },
            { $set: { revokedAt: new Date() } }
          );
        } else if (!tokenDoc.revokedAt) {
          tokenDoc.revokedAt = new Date();
          await tokenDoc.save();
        }
      }
    }

    clearRefreshCookie(res);

    if (actorUserId) {
      await recordAuditEvent({
        actorUserId,
        action: "USER_LOGOUT",
        entityType: "User",
        entityId: actorUserId,
        metadata: { allSessions: Boolean(req.body.allSessions) },
        req,
      });
    }

    return res.status(200).json({
      message: "Logged out successfully.",
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 * Retrieves current authenticated user profile and all associated business memberships.
 */
router.get("/me", authMiddleware, async (req, res, next) => {
  try {
    const user = await UserModel.findById(req.user.id);
    if (!user) {
      throw new ServiceError(
        "Authenticated user record not found.",
        "USER_NOT_FOUND",
        404
      );
    }

    const memberships = await BusinessMembershipModel.find({
      userId: user._id,
    }).populate("businessId");

    const validMemberships = memberships.filter((m) => m.businessId);

    return res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
      businesses: validMemberships.map((m) => ({
        id: m.businessId._id,
        name: m.businessId.name,
        currency: m.businessId.currency,
        openingCashBalance: m.businessId.openingCashBalance,
        safetyThreshold: m.businessId.safetyThreshold,
        role: m.role,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/business-context
 * Validates and retrieves current business metadata and user's role.
 */
router.get(
  "/business-context",
  authMiddleware,
  businessContextMiddleware,
  async (req, res) => {
    return res.status(200).json({
      business: {
        id: req.business._id,
        name: req.business.name,
        currency: req.business.currency,
        openingCashBalance: req.business.openingCashBalance,
        balanceAsOfDate: req.business.balanceAsOfDate,
        safetyThreshold: req.business.safetyThreshold,
      },
      membership: {
        role: req.role,
        joinedAt: req.membership.createdAt,
      },
    });
  }
);

module.exports = router;
