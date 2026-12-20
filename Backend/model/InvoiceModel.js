const mongoose = require("mongoose");
const { InvoiceSchema, INVOICE_STATUSES } = require("../schemas/InvoiceSchema");

const InvoiceModel =
  mongoose.models.Invoice || mongoose.model("Invoice", InvoiceSchema);

module.exports = {
  InvoiceModel,
  Invoice: InvoiceModel,
  INVOICE_STATUSES,
};
