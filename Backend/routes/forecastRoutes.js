const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const {
  run13WeekForecast,
  simulateWhatIf,
  getAnomalies,
  suggestExpenseCategory,
  saveForecastSnapshot,
  evaluateForecastAccuracy,
} = require("../services/forecastService");
const {
  buildBusinessCacheKey,
  getCachedJson,
  setCachedJson,
} = require("../utils/redisClient");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];

router.use(authMiddleware, businessContextMiddleware);

router.get("/13-week", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const asOfDate = req.query.asOfDate ? new Date(req.query.asOfDate) : new Date();
    const dateKey = req.query.asOfDate
      ? asOfDate.toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const cacheKey = buildBusinessCacheKey("forecast-13w", req.businessId, dateKey);

    if (req.query.refresh !== "true") {
      const cached = await getCachedJson(cacheKey);
      if (cached) {
        res.setHeader("X-Cache", "HIT");
        return res.status(200).json(cached);
      }
    }

    const result = await run13WeekForecast({
      businessId: req.businessId,
      asOfDate,
    });
    await setCachedJson(cacheKey, result, 300);
    res.setHeader("X-Cache", "MISS");
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post("/simulate", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const asOfDate = req.body?.asOfDate ? new Date(req.body.asOfDate) : new Date();
    const result = await simulateWhatIf({
      businessId: req.businessId,
      simulation: req.body?.simulation || {},
      asOfDate,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.get("/anomalies", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await getAnomalies({ businessId: req.businessId });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/suggest-category",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      const result = await suggestExpenseCategory({
        businessId: req.businessId,
        description: req.body?.description,
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

router.post("/snapshots", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const snapshot = await saveForecastSnapshot({
      businessId: req.businessId,
    });
    return res.status(201).json({ snapshot });
  } catch (err) {
    return next(err);
  }
});

router.get("/accuracy", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await evaluateForecastAccuracy({
      businessId: req.businessId,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
