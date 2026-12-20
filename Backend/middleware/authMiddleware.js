const jwt = require("jsonwebtoken");

/**
 * Middleware to verify JSON Web Token from Authorization header.
 * Attaches verified user context to req.user.
 */
const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: {
        message: "Authentication required. Please provide a valid Bearer token.",
        code: "AUTH_REQUIRED",
      },
    });
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      error: {
        message: "Authentication token missing.",
        code: "TOKEN_MISSING",
      },
    });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error("FATAL: JWT_SECRET environment variable is not configured.");
    return res.status(500).json({
      error: {
        message: "Server authentication configuration error.",
        code: "SERVER_CONFIG_ERROR",
      },
    });
  }

  try {
    const decoded = jwt.verify(token, secret);
    req.user = {
      id: decoded.id,
      email: decoded.email,
      defaultBusinessId: decoded.defaultBusinessId || null,
    };
    next();
  } catch (err) {
    const isExpired = err.name === "TokenExpiredError";
    return res.status(401).json({
      error: {
        message: isExpired
          ? "Authentication token has expired. Please log in again."
          : "Invalid authentication token.",
        code: isExpired ? "TOKEN_EXPIRED" : "TOKEN_INVALID",
      },
    });
  }
};

module.exports = authMiddleware;
