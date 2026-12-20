const mongoose = require("mongoose");
const { Schema } = mongoose;
const { EXPENSE_CATEGORIES } = require("./OperatingExpenseSchema");
const { isPositiveMinorUnits, isValidDate } = require("../utils/monetary");

const RULE_TYPES = ["OPERATING_EXPENSE", "DRAFT_INVOICE"];
const RULE_FREQUENCIES = ["WEEKLY", "MONTHLY", "QUARTERLY"];

const RecurringRuleSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: [true, "Business ID is required for recurring rule"],
      index: true,
    },
    ruleType: {
      type: String,
      required: true,
      uppercase: true,
      enum: RULE_TYPES,
    },
    title: {
      type: String,
      required: [true, "Rule title is required"],
      trim: true,
      maxlength: 150,
    },
    frequency: {
      type: String,
      required: true,
      uppercase: true,
      enum: RULE_FREQUENCIES,
      default: "MONTHLY",
    },
    nextRunDate: {
      type: Date,
      required: [true, "nextRunDate is required"],
      validate: {
        validator: isValidDate,
        message: "Valid nextRunDate is required",
      },
    },
    lastRunAt: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    // Payload fields for OPERATING_EXPENSE
    category: {
      type: String,
      uppercase: true,
      enum: EXPENSE_CATEGORIES,
      default: "MISCELLANEOUS",
    },
    amount: {
      type: Number,
      validate: {
        validator: function (v) {
          if (this.ruleType === "OPERATING_EXPENSE") {
            return isPositiveMinorUnits(v);
          }
          return v === undefined || isPositiveMinorUnits(v);
        },
        message: "Amount must be a positive integer in minor units (paise)",
      },
    },
    // Payload fields for DRAFT_INVOICE
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
    },
    lineItems: {
      type: [Schema.Types.Mixed],
      default: undefined,
    },
    taxAmount: {
      type: Number,
      default: 0,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  { timestamps: true }
);

RecurringRuleSchema.index({ businessId: 1, isActive: 1, nextRunDate: 1 });

module.exports = { RecurringRuleSchema, RULE_TYPES, RULE_FREQUENCIES };
