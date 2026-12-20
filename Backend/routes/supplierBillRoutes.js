const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const {
  validateHttpBillBodyKeys,
  validateHttpBillPaymentBodyKeys,
  formatSupplierBillWithSummary,
  createSupplierBill,
  updateDraftSupplierBill,
  receiveSupplierBill,
  cancelSupplierBill,
  getSupplierBillPaymentSummary,
  getSupplierBillById,
  listSupplierBills,
  recordSupplierBillPayment,
} = require("../services/supplierBillService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];
const CANCEL_ROLES = ["OWNER", "ADMIN"];

router.use(authMiddleware, businessContextMiddleware);

router.get("/", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await listSupplierBills({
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
    const result = await getSupplierBillById({
      businessId: req.businessId,
      supplierBillId: req.params.id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

router.get(
  "/:id/payments",
  roleMiddleware(READ_ROLES),
  async (req, res, next) => {
    try {
      const summary = await getSupplierBillPaymentSummary({
        businessId: req.businessId,
        supplierBillId: req.params.id,
      });
      return res.status(200).json({
        supplierBillId: summary.supplierBill._id,
        status: summary.supplierBill.status,
        totalAmountPaise: summary.totalAmountPaise,
        amountPaidPaise: summary.amountPaidPaise,
        outstandingAmountPaise: summary.outstandingAmountPaise,
        paymentCount: summary.paymentCount,
        payments: summary.payments,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post("/", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    validateHttpBillBodyKeys(req.body, { isUpdate: false });
    const billDoc = await createSupplierBill({
      ...req.body,
      businessId: req.businessId,
    });
    const supplierBill = formatSupplierBillWithSummary(billDoc, {
      amountPaidPaise: 0,
      paymentCount: 0,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "SUPPLIER_BILL_CREATED",
      entityType: "SupplierBill",
      entityId: billDoc._id,
      metadata: {
        billNumber: billDoc.billNumber,
        status: billDoc.status,
        totalAmountPaise: billDoc.totalAmount,
      },
      req,
    });
    return res.status(201).json({
      message: "Supplier bill created successfully.",
      supplierBill,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch("/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const billDoc = await updateDraftSupplierBill({
      businessId: req.businessId,
      supplierBillId: req.params.id,
      body: req.body,
    });
    const supplierBill = formatSupplierBillWithSummary(billDoc, {
      amountPaidPaise: 0,
      paymentCount: 0,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "SUPPLIER_BILL_UPDATED",
      entityType: "SupplierBill",
      entityId: billDoc._id,
      metadata: { updatedFields: Object.keys(req.body || {}) },
      req,
    });
    return res.status(200).json({
      message: "Draft supplier bill updated successfully.",
      supplierBill,
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/:id/receive",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      const billDoc = await receiveSupplierBill({
        businessId: req.businessId,
        supplierBillId: req.params.id,
      });
      const supplierBill = formatSupplierBillWithSummary(billDoc, {
        amountPaidPaise: 0,
        paymentCount: 0,
      });
      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "SUPPLIER_BILL_RECEIVED",
        entityType: "SupplierBill",
        entityId: billDoc._id,
        metadata: { totalAmountPaise: billDoc.totalAmount },
        req,
      });
      return res.status(200).json({
        message: "Supplier bill marked as RECEIVED.",
        supplierBill,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/:id/cancel",
  roleMiddleware(CANCEL_ROLES),
  async (req, res, next) => {
    try {
      const billDoc = await cancelSupplierBill({
        businessId: req.businessId,
        supplierBillId: req.params.id,
      });
      const supplierBill = formatSupplierBillWithSummary(billDoc, {
        amountPaidPaise: 0,
        paymentCount: 0,
      });
      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "SUPPLIER_BILL_CANCELLED",
        entityType: "SupplierBill",
        entityId: billDoc._id,
        req,
      });
      return res.status(200).json({
        message: "Supplier bill cancelled successfully.",
        supplierBill,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/:id/payments",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      validateHttpBillPaymentBodyKeys(req.body);
      const idempotencyKey =
        req.headers["idempotency-key"] ||
        req.headers["x-idempotency-key"] ||
        req.body.idempotencyKey;

      const result = await recordSupplierBillPayment(
        {
          ...req.body,
          idempotencyKey,
          businessId: req.businessId,
          supplierBillId: req.params.id,
        },
        req.app.locals.supplierBillTransactionOptions || {}
      );
      const supplierBill = formatSupplierBillWithSummary(result.supplierBill, {
        amountPaidPaise: result.amountPaidPaise,
      });
      if (!result.isIdempotentReplay) {
        await recordAuditEvent({
          businessId: req.businessId,
          actorUserId: req.user.id,
          actorEmail: req.user.email,
          action: "SUPPLIER_BILL_PAYMENT_RECORDED",
          entityType: "SupplierBillPayment",
          entityId: result.payment?._id,
          metadata: {
            supplierBillId: String(req.params.id),
            amountPaise: result.payment?.amount,
            method: result.payment?.method,
            newBillStatus: result.supplierBill?.status,
          },
          req,
        });
      }
      return res.status(result.isIdempotentReplay ? 200 : 201).json({
        message: result.isIdempotentReplay
          ? "Supplier bill payment already recorded (idempotent replay)."
          : "Supplier bill payment recorded successfully.",
        payment: result.payment,
        supplierBill,
        amountPaidPaise: result.amountPaidPaise,
        outstandingAmountPaise: result.outstandingAmountPaise,
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
