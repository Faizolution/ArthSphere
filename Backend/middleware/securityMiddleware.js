const rateLimit = require("express-rate-limit");
const { ServiceError } = require("../utils/ServiceError");

const FORBIDDEN_PROTOTYPE_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * Recursively detects MongoDB operator keys (`$...`) or prototype-pollution keys
 * in parsed JSON request bodies and query parameters without mutating Express 5's
 * read-only `req.query` getter.
 */
function findUnsafeKey(value, path = "", depth = 0) {
  if (value === null || value === undefined || typeof value !== "object") {
    return null;
  }
  if (depth > 12) {
    return "Payload nesting depth exceeded";
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findUnsafeKey(value[i], `${path}[${i}]`, depth + 1);
      if (hit) return hit;
    }
    return null;
  }

  for (const key of Object.keys(value)) {
    if (
      key.startsWith("$") ||
      /\[\$/.test(key) ||
      FORBIDDEN_PROTOTYPE_KEYS.has(key)
    ) {
      return `Disallowed key '${key}' in request payload`;
    }
    const hit = findUnsafeKey(
      value[key],
      path ? `${path}.${key}` : key,
      depth + 1
    );
    if (hit) return hit;
  }
  return null;
}

/**
 * Rejects requests containing MongoDB query operators (`$...`) or prototype-pollution
 * keys in `req.body` or `req.query`.
 */
function sanitizeInputMiddleware(req, res, next) {
  const bodyIssue = findUnsafeKey(req.body, "body");
  if (bodyIssue) {
    return next(new ServiceError(bodyIssue, "UNSAFE_REQUEST_KEY", 400));
  }

  const queryIssue = findUnsafeKey(req.query, "query");
  if (queryIssue) {
    return next(new ServiceError(queryIssue, "UNSAFE_REQUEST_KEY", 400));
  }

  return next();
}

/**
 * Express middleware factory for Zod request-body validation.
 * Attaches parsed & sanitized values back onto `req.body`.
 */
function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0] || {
        message: "Validation failed.",
        path: [],
      };
      const field =
        Array.isArray(firstIssue.path) && firstIssue.path.length > 0
          ? String(firstIssue.path[0])
          : undefined;

      return res.status(400).json({
        error: {
          message: firstIssue.message,
          code: "VALIDATION_FAILED",
          ...(field ? { field } : {}),
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
      });
    }

    req.body = parsed.data;
    return next();
  };
}

/**
 * Builds standard API and auth rate limiters.
 * Tests can set `DISABLE_RATE_LIMIT=true` or override limits explicitly.
 */
function createRateLimiters({
  authMax = Number(process.env.AUTH_RATE_LIMIT_MAX) || 25,
  apiMax = Number(process.env.API_RATE_LIMIT_MAX) || 300,
  windowMs = 15 * 60 * 1000,
} = {}) {
  const shouldSkip = () => process.env.DISABLE_RATE_LIMIT === "true";

  const authRateLimiter = rateLimit({
    windowMs,
    max: authMax,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkip,
    handler: (req, res) => {
      return res.status(429).json({
        error: {
          message:
            "Too many authentication attempts. Please wait before trying again.",
          code: "RATE_LIMIT_EXCEEDED",
        },
      });
    },
  });

  const apiRateLimiter = rateLimit({
    windowMs,
    max: apiMax,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkip,
    handler: (req, res) => {
      return res.status(429).json({
        error: {
          message: "Rate limit exceeded. Please slow down your requests.",
          code: "RATE_LIMIT_EXCEEDED",
        },
      });
    },
  });

  return { authRateLimiter, apiRateLimiter };
}

module.exports = {
  sanitizeInputMiddleware,
  validateBody,
  createRateLimiters,
};
