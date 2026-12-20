const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const {
  formatBusiness,
  listUserBusinesses,
  createBusinessForUser,
  updateCurrentBusiness,
  convertCurrentBusinessToPaise,
} = require("../services/businessService");

const router = express.Router();

router.use(authMiddleware);

/**
 * GET /api/businesses
 * Lists all business organizations the authenticated user belongs to.
 */
router.get("/", async (req, res, next) => {
  try {
    const businesses = await listUserBusinesses({ userId: req.user.id });
    return res.status(200).json({ items: businesses });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/businesses
 * Provisions a new business organization and assigns current user as OWNER.
 */
router.post("/", async (req, res, next) => {
  try {
    const business = await createBusinessForUser({
      userId: req.user.id,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: business.id,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "BUSINESS_CREATED",
      entityType: "Business",
      entityId: business.id,
      metadata: { name: business.name, currency: business.currency },
      req,
    });
    return res.status(201).json({
      message: "Business organization created successfully.",
      business,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/businesses/current
 * Retrieves the active business configuration and user's role.
 */
router.get(
  "/current",
  businessContextMiddleware,
  roleMiddleware(["OWNER", "ADMIN", "MEMBER", "VIEWER"]),
  async (req, res) => {
    return res.status(200).json({
      business: formatBusiness(req.business),
      role: req.role,
    });
  }
);

/**
 * PATCH /api/businesses/current
 * Updates active business settings (openingCashBalance, safetyThreshold, GSTIN, etc.).
 */
router.patch(
  "/current",
  businessContextMiddleware,
  roleMiddleware(["OWNER", "ADMIN"]),
  async (req, res, next) => {
    try {
      const business = await updateCurrentBusiness({
        businessId: req.businessId,
        body: req.body,
      });
      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "BUSINESS_UPDATED",
        entityType: "Business",
        entityId: req.businessId,
        metadata: { updatedFields: Object.keys(req.body || {}) },
        req,
      });
      return res.status(200).json({
        message: "Business settings updated successfully.",
        business,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/businesses/current/convert-to-paise
 * Explicitly converts a MAJOR_LEGACY business record to integer PAISE minor units.
 */
router.post(
  "/current/convert-to-paise",
  businessContextMiddleware,
  roleMiddleware(["OWNER"]),
  async (req, res, next) => {
    try {
      const result = await convertCurrentBusinessToPaise({
        businessId: req.businessId,
      });
      if (result.converted) {
        await recordAuditEvent({
          businessId: req.businessId,
          actorUserId: req.user.id,
          actorEmail: req.user.email,
          action: "BUSINESS_CONVERTED_TO_PAISE",
          entityType: "Business",
          entityId: req.businessId,
          req,
        });
      }
      return res.status(200).json({
        message: result.converted
          ? "Business monetary amounts converted to paise."
          : "Business already uses integer paise.",
        ...result,
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
