const mongoose = require("mongoose");
const {
  OperatingExpenseSchema,
  EXPENSE_CATEGORIES,
  OPERATING_EXPENSE_STATUSES,
} = require("../schemas/OperatingExpenseSchema");

const OperatingExpenseModel =
  mongoose.models.OperatingExpense ||
  mongoose.model("OperatingExpense", OperatingExpenseSchema);

module.exports = {
  OperatingExpenseModel,
  OperatingExpense: OperatingExpenseModel,
  EXPENSE_CATEGORIES,
  OPERATING_EXPENSE_STATUSES,
};
