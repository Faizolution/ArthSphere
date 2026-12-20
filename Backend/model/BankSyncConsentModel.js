const mongoose = require("mongoose");
const { BankSyncConsentSchema } = require("../schemas/BankSyncConsentSchema");

const BankSyncConsentModel =
  mongoose.models.BankSyncConsent ||
  mongoose.model("BankSyncConsent", BankSyncConsentSchema);

module.exports = { BankSyncConsentModel };
