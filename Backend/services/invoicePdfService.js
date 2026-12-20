const PDFDocument = require("pdfkit");
const QRCode = require("qrcode");
const { BusinessModel } = require("../model/BusinessModel");
const { getInvoiceById } = require("./invoiceService");
const { paiseToRupees } = require("../utils/monetary");

function formatMoneyText(paise, currency = "INR") {
  const major = paiseToRupees(paise || 0).toFixed(2);
  return `${currency} ${major}`;
}

function formatDateText(val) {
  if (!val) return "-";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? "-" : d.toISOString().slice(0, 10);
}

/**
 * Builds standard NPCI UPI payment URI for an outstanding invoice.
 */
function buildUpiPaymentUri({ upiVpa, businessName, outstandingPaise, currency, invoiceNumber }) {
  const amount = paiseToRupees(outstandingPaise).toFixed(2);
  const params = new URLSearchParams({
    pa: upiVpa,
    pn: businessName || "ArthSphere Business",
    am: amount,
    cu: currency || "INR",
    tr: invoiceNumber,
    tn: `Invoice ${invoiceNumber}`,
  });
  return `upi://pay?${params.toString()}`;
}

/**
 * Generates a GST-ready PDF invoice Buffer with optional embedded NPCI UPI QR code.
 */
async function generateInvoicePdf({ businessId, invoiceId }) {
  const [business, detail] = await Promise.all([
    BusinessModel.findById(businessId).lean(),
    getInvoiceById({ businessId, invoiceId }),
  ]);

  const { invoice, customer, totalAmountPaise, amountReceivedPaise, outstandingAmountPaise } =
    detail;
  const currency = invoice.currency || business?.currency || "INR";

  // Determine Intra-State (CGST+SGST) vs Inter-State (IGST) from GSTIN state codes
  const bizState = business?.stateCode || (business?.gstin ? business.gstin.slice(0, 2) : null);
  const custState = customer?.gstin ? customer.gstin.slice(0, 2) : null;
  const isIntraState = Boolean(bizState && custState && bizState === custState);
  const isInterState = Boolean(bizState && custState && bizState !== custState);

  let qrBuffer = null;
  let upiUri = null;
  if (
    business?.upiVpa &&
    outstandingAmountPaise > 0 &&
    invoice.status !== "CANCELLED" &&
    invoice.status !== "DRAFT"
  ) {
    upiUri = buildUpiPaymentUri({
      upiVpa: business.upiVpa,
      businessName: business.name,
      outstandingPaise: outstandingAmountPaise,
      currency,
      invoiceNumber: invoice.invoiceNumber,
    });
    qrBuffer = await QRCode.toBuffer(upiUri, { width: 120, margin: 1 });
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 45 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () =>
      resolve({
        buffer: Buffer.concat(chunks),
        filename: `${invoice.invoiceNumber || "invoice"}.pdf`,
        upiUri,
      })
    );
    doc.on("error", reject);

    // Header
    doc.fontSize(20).fillColor("#0F172A").text(business?.name || "ArthSphere Business");
    doc.fontSize(9).fillColor("#475569");
    if (business?.gstin) doc.text(`GSTIN: ${business.gstin}`);
    if (business?.upiVpa) doc.text(`UPI ID: ${business.upiVpa}`);

    doc
      .fontSize(16)
      .fillColor("#2563EB")
      .text(`TAX INVOICE: ${invoice.invoiceNumber}`, 45, 45, { align: "right" });
    doc
      .fontSize(9)
      .fillColor("#475569")
      .text(`Status: ${invoice.status}`, { align: "right" })
      .text(`Issue Date: ${formatDateText(invoice.issueDate)}`, { align: "right" })
      .text(`Due Date: ${formatDateText(invoice.dueDate)}`, { align: "right" });

    doc.moveDown(2);
    doc.moveTo(45, doc.y).lineTo(550, doc.y).strokeColor("#CBD5E1").stroke();
    doc.moveDown(1);

    // Bill To
    doc.fontSize(10).fillColor("#0F172A").text("Bill To:", { continued: false });
    doc.fontSize(10).fillColor("#334155").text(customer?.name || "Customer");
    if (customer?.gstin) doc.fontSize(9).text(`Customer GSTIN: ${customer.gstin}`);
    if (customer?.email) doc.fontSize(9).text(`Email: ${customer.email}`);
    if (customer?.address) doc.fontSize(9).text(customer.address);

    doc.moveDown(1.5);

    // Line Items Table Header
    const tableTop = doc.y;
    doc.fontSize(9).fillColor("#0F172A");
    doc.text("Description", 45, tableTop, { width: 230 });
    doc.text("HSN/SAC", 280, tableTop, { width: 65 });
    doc.text("Qty", 350, tableTop, { width: 45, align: "right" });
    doc.text("Unit Price", 400, tableTop, { width: 70, align: "right" });
    doc.text("Amount", 475, tableTop, { width: 75, align: "right" });
    doc.moveDown(0.5);
    doc.moveTo(45, doc.y).lineTo(550, doc.y).strokeColor("#94A3B8").stroke();
    doc.moveDown(0.4);

    for (const item of invoice.lineItems || []) {
      const y = doc.y;
      doc.fontSize(9).fillColor("#334155");
      doc.text(item.description || "", 45, y, { width: 230 });
      doc.text(item.hsnSac || "-", 280, y, { width: 65 });
      doc.text(String(item.quantity), 350, y, { width: 45, align: "right" });
      doc.text(formatMoneyText(item.unitPrice, currency), 400, y, {
        width: 70,
        align: "right",
      });
      doc.text(formatMoneyText(item.amount, currency), 475, y, {
        width: 75,
        align: "right",
      });
      doc.moveDown(0.6);
    }

    doc.moveTo(45, doc.y).lineTo(550, doc.y).strokeColor("#CBD5E1").stroke();
    doc.moveDown(0.8);

    // Totals & Tax Breakdown
    const addSummaryRow = (label, value, bold = false) => {
      const y = doc.y;
      doc
        .fontSize(bold ? 10 : 9)
        .fillColor(bold ? "#0F172A" : "#475569")
        .text(label, 340, y, { width: 120, align: "right" })
        .text(value, 465, y, { width: 85, align: "right" });
      doc.moveDown(0.4);
    };

    addSummaryRow("Subtotal:", formatMoneyText(invoice.subtotal, currency));
    if (invoice.discountAmount > 0) {
      addSummaryRow("Discount:", `- ${formatMoneyText(invoice.discountAmount, currency)}`);
    }
    if (isIntraState && invoice.taxAmount > 0) {
      const half = Math.floor(invoice.taxAmount / 2);
      const rem = invoice.taxAmount - half;
      addSummaryRow("CGST:", formatMoneyText(half, currency));
      addSummaryRow("SGST:", formatMoneyText(rem, currency));
    } else if (isInterState && invoice.taxAmount > 0) {
      addSummaryRow("IGST:", formatMoneyText(invoice.taxAmount, currency));
    } else {
      addSummaryRow("Tax / GST:", formatMoneyText(invoice.taxAmount, currency));
    }

    addSummaryRow("Total Amount:", formatMoneyText(totalAmountPaise, currency), true);
    addSummaryRow("Received:", formatMoneyText(amountReceivedPaise, currency));
    addSummaryRow("Outstanding:", formatMoneyText(outstandingAmountPaise, currency), true);

    if (qrBuffer) {
      doc.moveDown(1.5);
      const qrY = doc.y;
      doc.image(qrBuffer, 45, qrY, { width: 95 });
      doc
        .fontSize(9)
        .fillColor("#0F172A")
        .text("Scan & Pay via UPI", 150, qrY + 10)
        .fontSize(8)
        .fillColor("#475569")
        .text(`UPI ID: ${business.upiVpa}`, 150, qrY + 26)
        .text(
          `Payable Amount: ${formatMoneyText(outstandingAmountPaise, currency)}`,
          150,
          qrY + 40
        )
        .text(`Ref: ${invoice.invoiceNumber}`, 150, qrY + 54);
    }

    doc.end();
  });
}

module.exports = {
  buildUpiPaymentUri,
  generateInvoicePdf,
};
