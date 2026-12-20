const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { listAuditLogs } = require("../services/auditService");

const router = express.Router();

router.use(authMiddleware, businessContextMiddleware);

/**
 * GET /api/audit-logs
 * Lists immutable business-scoped audit events for OWNER and ADMIN roles.
 */
router.get("/", roleMiddleware(["OWNER", "ADMIN"]), async (req, res, next) => {
  try {
    const result = await listAuditLogs({
      businessId: req.businessId,
      query: req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
