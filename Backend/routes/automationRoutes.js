const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const {
  listRecurringRules,
  createRecurringRule,
  toggleRecurringRule,
  deleteRecurringRule,
  processDueRecurringRules,
  sendOverdueAndUpcomingReminders,
} = require("../services/automationService");
const {
  enqueueAutomationJob,
  getAutomationJobStatus,
} = require("../queues/automationQueue");
const { emitBusinessEvent } = require("../services/eventBusService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];
const ADMIN_ROLES = ["OWNER", "ADMIN"];

router.use(authMiddleware, businessContextMiddleware);

router.get("/recurring-rules", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await listRecurringRules({ businessId: req.businessId });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post("/recurring-rules", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const rule = await createRecurringRule({
      businessId: req.businessId,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "RECURRING_RULE_CREATED",
      entityType: "RecurringRule",
      entityId: rule._id,
      metadata: { title: rule.title, ruleType: rule.ruleType, frequency: rule.frequency },
      req,
    });
    return res.status(201).json({
      message: "Recurring rule created successfully.",
      rule,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch("/recurring-rules/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const rule = await toggleRecurringRule({
      businessId: req.businessId,
      ruleId: req.params.id,
      isActive: req.body?.isActive,
    });
    return res.status(200).json({ rule });
  } catch (err) {
    return next(err);
  }
});

router.delete("/recurring-rules/:id", roleMiddleware(ADMIN_ROLES), async (req, res, next) => {
  try {
    const result = await deleteRecurringRule({
      businessId: req.businessId,
      ruleId: req.params.id,
    });
    return res.status(200).json({
      message: "Recurring rule deleted.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/recurring-rules/run", roleMiddleware(ADMIN_ROLES), async (req, res, next) => {
  try {
    const asOfDate = req.body?.asOfDate ? new Date(req.body.asOfDate) : new Date();
    const result = await processDueRecurringRules({
      businessId: req.businessId,
      asOfDate,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "RECURRING_RULES_EXECUTED",
      entityType: "RecurringRule",
      metadata: { processedCount: result.processedCount },
      req,
    });
    await emitBusinessEvent({
      businessId: req.businessId,
      type: "LEDGER_UPDATED",
      payload: {
        source: "recurring-rules-run",
        processedCount: result.processedCount,
      },
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post("/reminders/dispatch", roleMiddleware(ADMIN_ROLES), async (req, res, next) => {
  try {
    const result = await sendOverdueAndUpcomingReminders({
      businessId: req.businessId,
      recipientOverrideEmail: req.body?.recipientOverrideEmail,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "PAYMENT_REMINDERS_DISPATCHED",
      entityType: "Invoice",
      metadata: {
        remindersSent: result.remindersSent,
        cashAlertTriggered: result.cashAlertTriggered,
      },
      req,
    });
    await emitBusinessEvent({
      businessId: req.businessId,
      type: "REMINDERS_DISPATCHED",
      payload: {
        remindersSent: result.remindersSent,
        cashAlertTriggered: result.cashAlertTriggered,
      },
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post("/jobs/reminders", roleMiddleware(ADMIN_ROLES), async (req, res, next) => {
  try {
    const job = await enqueueAutomationJob({
      name: "dispatch-reminders",
      businessId: req.businessId,
      data: { recipientOverrideEmail: req.body?.recipientOverrideEmail },
    });
    return res.status(202).json({ job });
  } catch (err) {
    return next(err);
  }
});

router.post("/jobs/recurring-rules", roleMiddleware(ADMIN_ROLES), async (req, res, next) => {
  try {
    const job = await enqueueAutomationJob({
      name: "run-recurring-rules",
      businessId: req.businessId,
      data: { asOfDate: req.body?.asOfDate },
    });
    return res.status(202).json({ job });
  } catch (err) {
    return next(err);
  }
});

router.get("/jobs/:jobId", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const job = await getAutomationJobStatus({
      businessId: req.businessId,
      jobId: req.params.jobId,
    });
    if (!job) {
      return res.status(404).json({
        error: { message: "Automation job not found.", code: "JOB_NOT_FOUND" },
      });
    }
    return res.status(200).json({ job });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
