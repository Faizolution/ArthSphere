const mongoose = require("mongoose");
const {
  SupplierBillSchema,
  SUPPLIER_BILL_STATUSES,
} = require("../schemas/SupplierBillSchema");

const SupplierBillModel =
  mongoose.models.SupplierBill ||
  mongoose.model("SupplierBill", SupplierBillSchema);

module.exports = {
  SupplierBillModel,
  SupplierBill: SupplierBillModel,
  SUPPLIER_BILL_STATUSES,
};
