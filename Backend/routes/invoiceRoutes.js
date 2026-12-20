const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const { generateInvoicePdf } = require("../services/invoicePdfService");
const { createInvoicePaymentLink } = require("../services/paymentLinkService");
const {
  validateHttpInvoiceBodyKeys,
  validateHttpPaymentBodyKeys,
  formatInvoiceWithSummary,
  createInvoice,
  updateDraftInvoice,
  issueInvoice,
  cancelInvoice,
  getInvoicePaymentSummary,
  getInvoiceById,
  listInvoices,
  recordInvoicePayment,
} = require("../services/invoiceService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];
const CANCEL_ROLES = ["OWNER", "ADMIN"];

// Enforce authentication and verified business-context resolution on all invoice endpoints
router.use(authMiddleware, businessContextMiddleware);

/**
 * GET /api/invoices
 * Lists invoices for the authenticated business with pagination, filtering, sorting,
 * customer summary, derived payment balances, overdue status, and receivables KPIs.
 */
router.get("/", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await listInvoices({
      businessId: req.businessId,
      query: req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/invoices/:id
 * Retrieves a single invoice belonging to the authenticated business along with
 * its customer details, payment receipt history, and authoritative balances.
 */
router.get("/:id", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await getInvoiceById({
      businessId: req.businessId,
      invoiceId: req.params.id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/invoices/:id/pdf
 * Generates and streams a GST-ready PDF invoice with optional NPCI UPI QR code.
 */
router.get("/:id/pdf", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const { buffer, filename } = await generateInvoicePdf({
      businessId: req.businessId,
      invoiceId: req.params.id,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${String(filename).replace(/[^a-zA-Z0-9._-]/g, "_")}"`
    );
    return res.status(200).send(buffer);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/invoices/:id/payment-link
 * Generates a Razorpay Payment Link (live Test Mode when RAZORPAY_KEY_ID/SECRET are set,
 * or deterministic sandbox link otherwise) with invoice notes for webhook auto-settlement.
 */
router.post(
  "/:id/payment-link",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      const linkResult = await createInvoicePaymentLink({
        businessId: req.businessId,
        invoiceId: req.params.id,
      });

      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "INVOICE_PAYMENT_LINK_CREATED",
        entityType: "Invoice",
        entityId: req.params.id,
        metadata: {
          mode: linkResult.mode,
          paymentLinkId: linkResult.paymentLinkId,
          outstandingAmountPaise: linkResult.outstandingAmountPaise,
        },
        req,
      });

      return res.status(201).json(linkResult);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/invoices/:id/payments
 * Retrieves payment receipt history and authoritative balance summary for an invoice.
 */
router.get(
  "/:id/payments",
  roleMiddleware(READ_ROLES),
  async (req, res, next) => {
    try {
      const summary = await getInvoicePaymentSummary({
        businessId: req.businessId,
        invoiceId: req.params.id,
      });
      return res.status(200).json({
        invoiceId: summary.invoice._id,
        status: summary.invoice.status,
        totalAmountPaise: summary.totalAmountPaise,
        amountReceivedPaise: summary.amountReceivedPaise,
        outstandingAmountPaise: summary.outstandingAmountPaise,
        receiptCount: summary.receiptCount,
        receipts: summary.receipts,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/invoices
 * Creates a new DRAFT or ISSUED invoice for an active customer in the authenticated business.
 * All line-item and document totals are calculated authoritatively in integer paise.
 */
router.post("/", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    validateHttpInvoiceBodyKeys(req.body, { isUpdate: false });
    const invoiceDoc = await createInvoice({
      ...req.body,
      businessId: req.businessId,
    });
    const invoice = formatInvoiceWithSummary(invoiceDoc, {
      amountReceivedPaise: 0,
      receiptCount: 0,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "INVOICE_CREATED",
      entityType: "Invoice",
      entityId: invoiceDoc._id,
      metadata: {
        invoiceNumber: invoiceDoc.invoiceNumber,
        status: invoiceDoc.status,
        totalAmountPaise: invoiceDoc.totalAmount,
      },
      req,
    });
    return res.status(201).json({
      message: "Invoice created successfully.",
      invoice,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/invoices/:id
 * Updates an existing DRAFT invoice scoped to the authenticated business.
 */
router.patch("/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const invoiceDoc = await updateDraftInvoice({
      businessId: req.businessId,
      invoiceId: req.params.id,
      body: req.body,
    });
    const invoice = formatInvoiceWithSummary(invoiceDoc, {
      amountReceivedPaise: 0,
      receiptCount: 0,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "INVOICE_UPDATED",
      entityType: "Invoice",
      entityId: invoiceDoc._id,
      metadata: { updatedFields: Object.keys(req.body || {}) },
      req,
    });
    return res.status(200).json({
      message: "Draft invoice updated successfully.",
      invoice,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/invoices/:id/issue
 * Transitions a DRAFT invoice to ISSUED status.
 */
router.post(
  "/:id/issue",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      const invoiceDoc = await issueInvoice({
        businessId: req.businessId,
        invoiceId: req.params.id,
      });
      const invoice = formatInvoiceWithSummary(invoiceDoc, {
        amountReceivedPaise: 0,
        receiptCount: 0,
      });
      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "INVOICE_ISSUED",
        entityType: "Invoice",
        entityId: invoiceDoc._id,
        metadata: {
          invoiceNumber: invoiceDoc.invoiceNumber,
          totalAmountPaise: invoiceDoc.totalAmount,
        },
        req,
      });
      return res.status(200).json({
        message: "Invoice issued successfully.",
        invoice,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/invoices/:id/cancel
 * Cancels a DRAFT or unpaid ISSUED invoice (restricted to OWNER and ADMIN).
 * Blocked if any payment receipt has been recorded against the invoice.
 */
router.post(
  "/:id/cancel",
  roleMiddleware(CANCEL_ROLES),
  async (req, res, next) => {
    try {
      const invoiceDoc = await cancelInvoice({
        businessId: req.businessId,
        invoiceId: req.params.id,
      });
      const invoice = formatInvoiceWithSummary(invoiceDoc, {
        amountReceivedPaise: 0,
        receiptCount: 0,
      });
      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "INVOICE_CANCELLED",
        entityType: "Invoice",
        entityId: invoiceDoc._id,
        metadata: { invoiceNumber: invoiceDoc.invoiceNumber },
        req,
      });
      return res.status(200).json({
        message: "Invoice cancelled successfully.",
        invoice,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/invoices/:id/payments
 * Records a partial or full PaymentReceipt against an ISSUED or PARTIALLY_PAID invoice.
 * Uses the existing transaction manager and fails safely with 503 TRANSACTION_UNSUPPORTED
 * when MongoDB multi-document transactions are unavailable.
 * Supports idempotency keys with graceful replay.
 */
router.post(
  "/:id/payments",
  roleMiddleware(WRITE_ROLES),
  async (req, res, next) => {
    try {
      validateHttpPaymentBodyKeys(req.body);
      const idempotencyKey =
        req.headers["idempotency-key"] ||
        req.headers["x-idempotency-key"] ||
        req.body.idempotencyKey;

      const result = await recordInvoicePayment(
        {
          ...req.body,
          idempotencyKey,
          businessId: req.businessId,
          invoiceId: req.params.id,
        },
        req.app.locals.invoiceTransactionOptions || {}
      );
      const invoice = formatInvoiceWithSummary(result.invoice, {
        amountReceivedPaise: result.amountReceivedPaise,
        receiptCount: undefined,
      });
      if (!result.isIdempotentReplay) {
        await recordAuditEvent({
          businessId: req.businessId,
          actorUserId: req.user.id,
          actorEmail: req.user.email,
          action: "INVOICE_PAYMENT_RECORDED",
          entityType: "PaymentReceipt",
          entityId: result.receipt?._id,
          metadata: {
            invoiceId: String(req.params.id),
            amountPaise: result.receipt?.amount,
            method: result.receipt?.method,
            newInvoiceStatus: result.invoice?.status,
          },
          req,
        });
      }
      return res.status(result.isIdempotentReplay ? 200 : 201).json({
        message: result.isIdempotentReplay
          ? "Payment receipt already recorded (idempotent replay)."
          : "Payment receipt recorded successfully.",
        receipt: result.receipt,
        invoice,
        amountReceivedPaise: result.amountReceivedPaise,
        outstandingAmountPaise: result.outstandingAmountPaise,
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;


