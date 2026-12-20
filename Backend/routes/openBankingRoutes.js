const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const {
  getProviderStatus,
  listConsents,
  linkPlaidSandbox,
  createConsent,
  syncConsentStatus,
  fetchTransactionsAndPreview,
  lookupIfscDetails,
} = require("../services/accountAggregatorService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];

router.use(authMiddleware, businessContextMiddleware);

router.get("/status", roleMiddleware(READ_ROLES), (req, res) => {
  return res.status(200).json(getProviderStatus());
});

router.get("/ifsc/:code", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const details = await lookupIfscDetails(req.params.code);
    return res.status(200).json(details);
  } catch (err) {
    return next(err);
  }
});

router.get("/consents", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await listConsents({ businessId: req.businessId });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post("/consents", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const result = await createConsent({
      businessId: req.businessId,
      vua: req.body?.vua,
      fromDate: req.body?.fromDate,
      toDate: req.body?.toDate,
      redirectUrl: req.body?.redirectUrl,
    });

    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "AA_CONSENT_INITIATED",
      entityType: "BankSyncConsent",
      entityId: result.consent._id,
      metadata: {
        provider: "SETU_AA",
        mode: result.consent.mode,
        vua: result.consent.vua,
        externalConsentId: result.consent.externalConsentId,
      },
      req,
    });

    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/plaid/link-sandbox",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      const result = await linkPlaidSandbox({
        businessId: req.businessId,
        institutionId: req.body?.institutionId,
        institutionName: req.body?.institutionName,
        fromDate: req.body?.fromDate,
        toDate: req.body?.toDate,
      });

      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "PLAID_SANDBOX_LINKED",
        entityType: "BankSyncConsent",
        entityId: result.consent._id,
        metadata: {
          provider: result.consent.provider,
          mode: result.consent.mode,
          externalConsentId: result.consent.externalConsentId,
        },
        req,
      });

      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/consents/:id/sync",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      const result = await syncConsentStatus({
        businessId: req.businessId,
        consentRecordId: req.params.id,
        simulateApprove: Boolean(req.body?.simulateApprove),
      });
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/consents/:id/fetch-transactions",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      const result = await fetchTransactionsAndPreview({
        businessId: req.businessId,
        consentRecordId: req.params.id,
      });

      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "AA_BANK_FEED_FETCHED",
        entityType: "BankSyncConsent",
        entityId: result.consent._id,
        metadata: {
          mode: result.mode,
          sessionId: result.sessionId,
          txnCount: result.transactions.length,
          matchedCount: result.reconciliationPreview.matchedCount,
        },
        req,
      });

      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
