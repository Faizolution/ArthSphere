const mongoose = require("mongoose");
const { AuditLogModel } = require("../model/AuditLogModel");
const { assertValidBusinessId } = require("./businessIntegrityService");
const {
  parseStrictPositiveInt,
  buildPaginationMeta,
} = require("../utils/queryHelpers");

const SENSITIVE_KEY_PATTERN =
  /^(password|token|refreshToken|accessToken|secret|authorization|jwt)$/i;

/**
 * Recursively strips sensitive credential keys from audit metadata objects.
 */
function sanitizeAuditMetadata(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 4) return "[Truncated]";
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeAuditMetadata(item, depth + 1));
  }
  if (value instanceof Date || value instanceof mongoose.Types.ObjectId) {
    return value;
  }
  if (typeof value === "object") {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        clean[k] = "[REDACTED]";
      } else {
        clean[k] = sanitizeAuditMetadata(v, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

/**
 * Extracts safe client network metadata from an Express request.
 */
function extractRequestMeta(req) {
  if (!req) return { ipAddress: undefined, userAgent: undefined };
  const rawIp =
    (typeof req.ip === "string" && req.ip) ||
    (req.socket && req.socket.remoteAddress) ||
    undefined;
  const rawUa =
    req.headers && typeof req.headers["user-agent"] === "string"
      ? req.headers["user-agent"].slice(0, 300)
      : undefined;

  return {
    ipAddress: rawIp ? String(rawIp).slice(0, 64) : undefined,
    userAgent: rawUa,
  };
}

/**
 * Records an immutable audit event. Skips gracefully if Mongoose is disconnected
 * (e.g., isolated unit tests without DB) and never leaks credentials into logs.
 */
async function recordAuditEvent({
  businessId = null,
  actorUserId = null,
  actorEmail = undefined,
  action,
  entityType,
  entityId = undefined,
  metadata = {},
  req = null,
  session = null,
}) {
  if (mongoose.connection.readyState !== 1) {
    return null;
  }

  try {
    const { ipAddress, userAgent } = extractRequestMeta(req);
    const doc = new AuditLogModel({
      businessId: businessId || null,
      actorUserId: actorUserId || null,
      actorEmail: actorEmail || (req?.user?.email ? req.user.email : undefined),
      action: String(action || "UNKNOWN_ACTION").trim().toUpperCase(),
      entityType: String(entityType || "Unknown").trim(),
      entityId: entityId !== undefined && entityId !== null ? String(entityId) : undefined,
      metadata: sanitizeAuditMetadata(metadata || {}),
      ipAddress,
      userAgent,
    });

    await doc.save(session ? { session } : undefined);
    return doc;
  } catch (err) {
    console.warn("Audit log persistence warning:", err.message);
    return null;
  }
}

/**
 * Lists business-scoped audit logs with pagination and optional filtering.
 */
async function listAuditLogs({ businessId, query = {} }) {
  assertValidBusinessId(businessId);

  const page = parseStrictPositiveInt(query.page, 1, "page");
  const limit = parseStrictPositiveInt(query.limit, 25, "limit", 100);

  const filter = { businessId };
  if (typeof query.entityType === "string" && query.entityType.trim()) {
    filter.entityType = query.entityType.trim();
  }
  if (typeof query.action === "string" && query.action.trim()) {
    filter.action = query.action.trim().toUpperCase();
  }

  const skip = (page - 1) * limit;
  const [items, totalItems] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, totalItems }),
  };
}

module.exports = {
  sanitizeAuditMetadata,
  extractRequestMeta,
  recordAuditEvent,
  listAuditLogs,
};
