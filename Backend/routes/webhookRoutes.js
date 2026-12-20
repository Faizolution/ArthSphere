const express = require("express");
const crypto = require("crypto");
const { recordInvoicePayment } = require("../services/invoiceService");
const { recordAuditEvent } = require("../services/auditService");
const { emitBusinessEvent } = require("../services/eventBusService");
const { processSetuWebhook } = require("../services/accountAggregatorService");
const { ServiceError } = require("../utils/ServiceError");

const router = express.Router();

const RAZORPAY_METHOD_MAP = {
  upi: "UPI",
  card: "CARD",
  netbanking: "BANK_TRANSFER",
  emandate: "BANK_TRANSFER",
  nach: "BANK_TRANSFER",
  wallet: "OTHER",
};

function verifyRazorpaySignature(rawBodyBuffer, signature, secret) {
  if (!rawBodyBuffer || !signature || !secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBodyBuffer)
    .digest("hex");

  const sigBuf = Buffer.from(String(signature), "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * POST /api/webhooks/razorpay
 * Public HMAC-SHA256 verified webhook endpoint that idempotently settles
 * an ArthSphere invoice when Razorpay captures payment.
 */
router.post("/razorpay", async (req, res, next) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
      throw new ServiceError(
        "Razorpay webhook secret is not configured.",
        "WEBHOOK_NOT_CONFIGURED",
        503
      );
    }

    const signature = req.headers["x-razorpay-signature"];
    const rawPayload = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));

    if (!verifyRazorpaySignature(rawPayload, signature, secret)) {
      throw new ServiceError(
        "Invalid Razorpay webhook signature.",
        "INVALID_WEBHOOK_SIGNATURE",
        401
      );
    }

    const eventType = req.body?.event;
    if (!["payment.captured", "payment_link.paid"].includes(eventType)) {
      return res.status(200).json({
        received: true,
        ignored: true,
        event: eventType || "unknown",
      });
    }

    const paymentEntity = req.body?.payload?.payment?.entity || {};
    const notes = paymentEntity.notes || {};
    const businessId = notes.businessId;
    const invoiceId = notes.invoiceId;
    const paymentId = paymentEntity.id;
    const amountPaise = Number(paymentEntity.amount);

    if (!businessId || !invoiceId || !paymentId || !Number.isInteger(amountPaise)) {
      throw new ServiceError(
        "Webhook payload missing required ArthSphere invoice notes or integer amount.",
        "INVALID_WEBHOOK_PAYLOAD",
        400
      );
    }

    const mappedMethod =
      RAZORPAY_METHOD_MAP[String(paymentEntity.method || "").toLowerCase()] ||
      "OTHER";

    const result = await recordInvoicePayment(
      {
        businessId,
        invoiceId,
        amount: amountPaise,
        paymentDate: paymentEntity.created_at
          ? new Date(paymentEntity.created_at * 1000)
          : new Date(),
        method: mappedMethod,
        reference: paymentEntity.acquirer_data?.upi_transaction_id || paymentId,
        idempotencyKey: `razorpay:${paymentId}`,
        notes: `Settled automatically via Razorpay webhook (${eventType})`,
      },
      req.app.locals.invoiceTransactionOptions || {}
    );

    if (!result.isIdempotentReplay) {
      await recordAuditEvent({
        businessId,
        action: "INVOICE_PAYMENT_WEBHOOK",
        entityType: "PaymentReceipt",
        entityId: result.receipt?._id,
        metadata: {
          gateway: "RAZORPAY",
          paymentId,
          invoiceId,
          amountPaise,
          method: mappedMethod,
        },
        req,
      });

      await emitBusinessEvent({
        businessId,
        type: "PAYMENT_RECEIVED",
        payload: {
          source: "RAZORPAY_WEBHOOK",
          paymentId,
          invoiceId: String(invoiceId),
          amountPaise,
          method: mappedMethod,
        },
      });
    }

    return res.status(result.isIdempotentReplay ? 200 : 201).json({
      received: true,
      isIdempotentReplay: Boolean(result.isIdempotentReplay),
      invoiceId,
      receiptId: result.receipt?._id,
      outstandingAmountPaise: result.outstandingAmountPaise,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/webhooks/setu-aa
 * Receives Setu Account Aggregator consent status and FI readiness notifications.
 */
router.post("/setu-aa", async (req, res, next) => {
  try {
    const result = await processSetuWebhook({
      rawBody: req.rawBody,
      headers: req.headers,
      body: req.body,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
