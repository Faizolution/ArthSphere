const mongoose = require("mongoose");
const { AuditLogSchema } = require("../schemas/AuditLogSchema");

const AuditLogModel =
  mongoose.models.AuditLog || mongoose.model("AuditLog", AuditLogSchema);

module.exports = {
  AuditLogModel,
  AuditLog: AuditLogModel,
};
