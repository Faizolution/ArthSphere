const mongoose = require("mongoose");
const { BusinessSchema } = require("../schemas/BusinessSchema");

const BusinessModel =
  mongoose.models.Business || mongoose.model("Business", BusinessSchema);

module.exports = { BusinessModel, Business: BusinessModel };
