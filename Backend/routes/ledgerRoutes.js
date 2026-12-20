const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { getLedgerSummary } = require("../services/ledgerSummaryService");
const {
  buildBusinessCacheKey,
  getCachedJson,
  setCachedJson,
} = require("../utils/redisClient");

const router = express.Router();

router.use(authMiddleware, businessContextMiddleware);

/**
 * GET /api/ledger/summary
 * Returns real-time cash balance, AR/AP aging buckets, unpaid expenses, and GST summary in paise.
 * Cached per business (TTL 5 min) and invalidated immediately on any ledger mutation.
 */
router.get(
  "/summary",
  roleMiddleware(["OWNER", "ADMIN", "MEMBER", "VIEWER"]),
  async (req, res, next) => {
    try {
      const cacheKey = buildBusinessCacheKey("ledger-summary", req.businessId);
      if (req.query.refresh !== "true") {
        const cached = await getCachedJson(cacheKey);
        if (cached) {
          res.setHeader("X-Cache", "HIT");
          return res.status(200).json(cached);
        }
      }

      const summary = await getLedgerSummary({ businessId: req.businessId });
      await setCachedJson(cacheKey, summary, 300);
      res.setHeader("X-Cache", "MISS");
      return res.status(200).json(summary);
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
