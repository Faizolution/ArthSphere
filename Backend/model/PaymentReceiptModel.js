const mongoose = require("mongoose");
const {
  PaymentReceiptSchema,
  PAYMENT_METHODS,
} = require("../schemas/PaymentReceiptSchema");

const PaymentReceiptModel =
  mongoose.models.PaymentReceipt ||
  mongoose.model("PaymentReceipt", PaymentReceiptSchema);

module.exports = {
  PaymentReceiptModel,
  PaymentReceipt: PaymentReceiptModel,
  PAYMENT_METHODS,
};
