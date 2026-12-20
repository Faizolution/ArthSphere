const mongoose = require("mongoose");
const {
  RecurringRuleSchema,
  RULE_TYPES,
  RULE_FREQUENCIES,
} = require("../schemas/RecurringRuleSchema");

const RecurringRuleModel =
  mongoose.models.RecurringRule ||
  mongoose.model("RecurringRule", RecurringRuleSchema);

module.exports = {
  RecurringRuleModel,
  RecurringRule: RecurringRuleModel,
  RULE_TYPES,
  RULE_FREQUENCIES,
};
