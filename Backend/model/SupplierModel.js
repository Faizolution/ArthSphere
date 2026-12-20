const mongoose = require("mongoose");
const { SupplierSchema } = require("../schemas/SupplierSchema");

const SupplierModel =
  mongoose.models.Supplier || mongoose.model("Supplier", SupplierSchema);

const indexStatus = {
  initialized: false,
  ok: false,
  error: null,
};

SupplierModel.on("index", (err) => {
  indexStatus.initialized = true;
  if (err) {
    indexStatus.ok = false;
    indexStatus.error = err.message;
    console.warn(
      "[SupplierModel Index Warning] Failed to build MongoDB indexes (compound unique GSTIN index is NOT enforced at DB level until duplicate records are remediated):",
      err.message
    );
  } else {
    indexStatus.ok = true;
    indexStatus.error = null;
  }
});

SupplierModel.getIndexStatus = () => ({ ...indexStatus });

module.exports = {
  SupplierModel,
  Supplier: SupplierModel,
};
