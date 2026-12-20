const mongoose = require("mongoose");
const {
  SupplierBillPaymentSchema,
  PAYMENT_METHODS,
} = require("../schemas/SupplierBillPaymentSchema");

const SupplierBillPaymentModel =
  mongoose.models.SupplierBillPayment ||
  mongoose.model("SupplierBillPayment", SupplierBillPaymentSchema);

module.exports = {
  SupplierBillPaymentModel,
  SupplierBillPayment: SupplierBillPaymentModel,
  PAYMENT_METHODS,
};
