const mongoose = require("mongoose");
const {
  BusinessMembershipSchema,
} = require("../schemas/BusinessMembershipSchema");

const BusinessMembershipModel =
  mongoose.models.BusinessMembership ||
  mongoose.model("BusinessMembership", BusinessMembershipSchema);

module.exports = {
  BusinessMembershipModel,
  BusinessMembership: BusinessMembershipModel,
};
