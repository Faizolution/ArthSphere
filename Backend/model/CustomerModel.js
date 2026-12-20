const mongoose = require("mongoose");
const { CustomerSchema } = require("../schemas/CustomerSchema");

const CustomerModel =
  mongoose.models.Customer || mongoose.model("Customer", CustomerSchema);

const indexStatus = {
  initialized: false,
  ok: false,
  error: null,
};

CustomerModel.on("index", (err) => {
  indexStatus.initialized = true;
  if (err) {
    indexStatus.ok = false;
    indexStatus.error = err.message;
    console.warn(
      "[CustomerModel Index Warning] Failed to build MongoDB indexes (compound unique GSTIN index is NOT enforced at DB level until duplicate records are remediated):",
      err.message
    );
  } else {
    indexStatus.ok = true;
    indexStatus.error = null;
  }
});

CustomerModel.getIndexStatus = () => ({ ...indexStatus });

module.exports = {
  CustomerModel,
  Customer: CustomerModel,
};
