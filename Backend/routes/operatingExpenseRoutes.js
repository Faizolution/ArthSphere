const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const {
  createOperatingExpense,
  getOperatingExpenseById,
  updateOperatingExpense,
  payOperatingExpense,
  cancelOperatingExpense,
  listOperatingExpenses,
} = require("../services/operatingExpenseService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];
const CANCEL_ROLES = ["OWNER", "ADMIN"];

router.use(authMiddleware, businessContextMiddleware);

router.get("/", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await listOperatingExpenses({
      businessId: req.businessId,
      query: req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.get("/:id", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const expense = await getOperatingExpenseById({
      businessId: req.businessId,
      expenseId: req.params.id,
    });
    return res.status(200).json({ expense });
  } catch (err) {
    return next(err);
  }
});

router.post("/", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const expense = await createOperatingExpense({
      businessId: req.businessId,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "EXPENSE_CREATED",
      entityType: "OperatingExpense",
      entityId: expense._id,
      metadata: {
        category: expense.category,
        status: expense.status,
        amountPaise: expense.amount,
      },
      req,
    });
    return res.status(201).json({
      message: "Operating expense created successfully.",
      expense,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch("/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const expense = await updateOperatingExpense({
      businessId: req.businessId,
      expenseId: req.params.id,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "EXPENSE_UPDATED",
      entityType: "OperatingExpense",
      entityId: expense._id,
      metadata: { updatedFields: Object.keys(req.body || {}) },
      req,
    });
    return res.status(200).json({
      message: "Operating expense updated successfully.",
      expense,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/:id/pay", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const expense = await payOperatingExpense({
      businessId: req.businessId,
      expenseId: req.params.id,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "EXPENSE_PAID",
      entityType: "OperatingExpense",
      entityId: expense._id,
      metadata: {
        amountPaise: expense.amount,
        paymentMethod: expense.paymentMethod,
      },
      req,
    });
    return res.status(200).json({
      message: "Operating expense marked as PAID.",
      expense,
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/:id/cancel",
  roleMiddleware(CANCEL_ROLES),
  async (req, res, next) => {
    try {
      const expense = await cancelOperatingExpense({
        businessId: req.businessId,
        expenseId: req.params.id,
      });
      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "EXPENSE_CANCELLED",
        entityType: "OperatingExpense",
        entityId: expense._id,
        req,
      });
      return res.status(200).json({
        message: "Operating expense cancelled successfully.",
        expense,
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
