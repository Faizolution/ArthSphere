const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const {
  getProfitAndLossReport,
  getDirectCashFlowReport,
  getGstSummaryReport,
  exportFinancialReport,
} = require("../services/reportExportService");

const router = express.Router();
const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];

router.use(authMiddleware, businessContextMiddleware);

router.get("/pnl", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const report = await getProfitAndLossReport({
      businessId: req.businessId,
      from: req.query.from,
      to: req.query.to,
    });
    return res.status(200).json(report);
  } catch (err) {
    return next(err);
  }
});

router.get("/cashflow", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const report = await getDirectCashFlowReport({
      businessId: req.businessId,
      from: req.query.from,
      to: req.query.to,
    });
    return res.status(200).json(report);
  } catch (err) {
    return next(err);
  }
});

router.get("/gst-summary", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const report = await getGstSummaryReport({
      businessId: req.businessId,
      from: req.query.from,
      to: req.query.to,
    });
    return res.status(200).json(report);
  } catch (err) {
    return next(err);
  }
});

router.get("/export", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await exportFinancialReport({
      businessId: req.businessId,
      reportType: req.query.type || "pnl",
      format: req.query.format || "csv",
      from: req.query.from,
      to: req.query.to,
    });

    res.setHeader("Content-Type", result.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`
    );
    return res.status(200).send(result.buffer);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
