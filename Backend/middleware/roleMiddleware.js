/**
 * Middleware factory to enforce role-based access control within an authorized business.
 * Must be executed after businessContextMiddleware.
 *
 * @param {Array<string>} allowedRoles - E.g. ['OWNER', 'ADMIN']
 */
const roleMiddleware = (allowedRoles = ["OWNER"]) => {
  return (req, res, next) => {
    if (!req.membership || !req.role) {
      return res.status(500).json({
        error: {
          message:
            "Role check requires businessContextMiddleware to run first.",
          code: "MIDDLEWARE_ORDER_ERROR",
        },
      });
    }

    if (!allowedRoles.includes(req.role)) {
      return res.status(403).json({
        error: {
          message: `Insufficient permissions. Operation requires one of the following roles: ${allowedRoles.join(
            ", "
          )}. Your role is ${req.role}.`,
          code: "INSUFFICIENT_ROLE_PERMISSIONS",
        },
      });
    }

    next();
  };
};

module.exports = roleMiddleware;
