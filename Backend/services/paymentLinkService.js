const crypto = require("crypto");
const { InvoiceModel } = require("../model/InvoiceModel");
const { BusinessModel } = require("../model/BusinessModel");
const { getInvoicePaymentSummary } = require("./invoiceService");
const { ServiceError } = require("../utils/ServiceError");

function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  const configured = Boolean(keyId && keySecret);
  return {
    configured,
    mode: configured ? "razorpay-live" : "sandbox-simulated",
    keyId,
    keySecret,
    missingKeys: [
      ...(keyId ? [] : ["RAZORPAY_KEY_ID"]),
      ...(keySecret ? [] : ["RAZORPAY_KEY_SECRET"]),
    ],
  };
}

/**
 * Generates an online Razorpay Payment Link for an open invoice with embedded
 * `notes.businessId` and `notes.invoiceId` so `/api/webhooks/razorpay` can
 * automatically settle the invoice upon customer payment.
 */
async function createInvoicePaymentLink({ businessId, invoiceId }) {
  const summary = await getInvoicePaymentSummary({ businessId, invoiceId });
  const { invoice, customer, outstandingAmountPaise } = summary;

  if (!["ISSUED", "PARTIALLY_PAID"].includes(invoice.status)) {
    throw new ServiceError(
      `Payment link can only be generated for ISSUED or PARTIALLY_PAID invoices (current status: ${invoice.status}).`,
      "INVALID_INVOICE_STATUS",
      400
    );
  }

  if (outstandingAmountPaise <= 0) {
    throw new ServiceError(
      "Invoice has zero outstanding balance.",
      "INVOICE_ALREADY_SETTLED",
      400
    );
  }

  const cfg = getRazorpayConfig();
  const business = await BusinessModel.findById(businessId)
    .select("name currency")
    .lean();

  let paymentLinkId;
  let paymentLinkUrl;
  let paymentLinkStatus = "created";

  if (cfg.configured) {
    const authHeader = `Basic ${Buffer.from(
      `${cfg.keyId}:${cfg.keySecret}`,
      "utf8"
    ).toString("base64")}`;

    const payload = {
      amount: outstandingAmountPaise,
      currency: invoice.currency || business?.currency || "INR",
      accept_partial: true,
      reference_id: `${invoice.invoiceNumber}-${Date.now().toString().slice(-6)}`,
      description: `Invoice ${invoice.invoiceNumber} — ${business?.name || "ArthSphere"}`,
      customer: {
        name: customer?.name || "Customer",
        ...(customer?.email ? { email: customer.email } : {}),
        ...(customer?.phone ? { contact: String(customer.phone) } : {}),
      },
      notify: {
        email: Boolean(customer?.email),
        sms: false,
      },
      reminder_enable: true,
      notes: {
        businessId: String(businessId),
        invoiceId: String(invoice._id),
        invoiceNumber: invoice.invoiceNumber,
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    if (typeof timer.unref === "function") timer.unref();

    try {
      const resp = await fetch("https://api.razorpay.com/v1/payment_links", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new ServiceError(
          data?.error?.description || `Razorpay API error (${resp.status})`,
          "RAZORPAY_API_ERROR",
          resp.status >= 400 && resp.status < 500 ? resp.status : 502
        );
      }

      paymentLinkId = data.id;
      paymentLinkUrl = data.short_url;
      paymentLinkStatus = data.status || "created";
    } finally {
      clearTimeout(timer);
    }
  } else {
    const token = crypto
      .createHash("sha256")
      .update(`${businessId}:${invoice._id}:${outstandingAmountPaise}`)
      .digest("hex")
      .slice(0, 10);
    paymentLinkId = `plink_sandbox_${token}`;
    paymentLinkUrl = `https://rzp.io/i/arthsphere-${token}`;
  }

  await InvoiceModel.updateOne(
    { _id: invoice._id, businessId },
    {
      $set: {
        paymentLinkId,
        paymentLinkUrl,
        paymentLinkStatus,
      },
    }
  );

  return {
    mode: cfg.mode,
    configured: cfg.configured,
    missingKeys: cfg.missingKeys,
    invoiceId: String(invoice._id),
    invoiceNumber: invoice.invoiceNumber,
    outstandingAmountPaise,
    paymentLinkId,
    paymentLinkUrl,
    paymentLinkStatus,
  };
}

module.exports = {
  getRazorpayConfig,
  createInvoicePaymentLink,
};
