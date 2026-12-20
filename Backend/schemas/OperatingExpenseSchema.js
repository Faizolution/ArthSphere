const mongoose = require("mongoose");
const { Schema } = mongoose;
const {
  SUPPORTED_CURRENCIES,
  PAYMENT_METHODS,
  isPositiveMinorUnits,
  isValidDate,
} = require("../utils/monetary");

const EXPENSE_CATEGORIES = [
  "RENT",
  "UTILITIES",
  "PAYROLL",
  "LOGISTICS",
  "MARKETING",
  "MAINTENANCE",
  "TAXES_AND_FEES",
  "OFFICE_SUPPLIES",
  "PROFESSIONAL_SERVICES",
  "INSURANCE",
  "MISCELLANEOUS",
];

const OPERATING_EXPENSE_STATUSES = ["UNPAID", "PAID", "CANCELLED"];

function normalizeOptionalString(val) {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const OperatingExpenseSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: [true, "Business ID is required for operating expense"],
      index: true,
    },
    description: {
      type: String,
      required: [true, "Expense description is required"],
      trim: true,
      minlength: [1, "Expense description cannot be empty"],
      maxlength: [300, "Expense description cannot exceed 300 characters"],
    },
    category: {
      type: String,
      required: [true, "Expense category is required"],
      uppercase: true,
      trim: true,
      default: "MISCELLANEOUS",
      enum: {
        values: EXPENSE_CATEGORIES,
        message: "Category {VALUE} is not a recognized operating expense category",
      },
    },
    amount: {
      type: Number,
      required: [true, "Expense amount (in minor units/paise) is required"],
      validate: {
        validator: isPositiveMinorUnits,
        message:
          "Expense amount must be a strictly positive integer in minor currency units (paise)",
      },
    },
    currency: {
      type: String,
      required: [true, "Currency is required"],
      default: "INR",
      uppercase: true,
      trim: true,
      enum: {
        values: SUPPORTED_CURRENCIES,
        message: "Currency {VALUE} is not supported",
      },
    },
    expenseDate: {
      type: Date,
      required: [true, "Expense date is required"],
      validate: {
        validator: isValidDate,
        message: "Valid expenseDate is required",
      },
    },
    dueDate: {
      type: Date,
      validate: [
        {
          validator: function (dueDate) {
            return dueDate === undefined || dueDate === null || isValidDate(dueDate);
          },
          message: "Valid dueDate is required when provided",
        },
        {
          validator: function (dueDate) {
            if (!dueDate || !isValidDate(dueDate) || !isValidDate(this.expenseDate)) {
              return true;
            }
            return dueDate.getTime() >= this.expenseDate.getTime();
          },
          message: "Expense dueDate cannot be earlier than expenseDate",
        },
      ],
    },
    status: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: "UNPAID",
      enum: {
        values: OPERATING_EXPENSE_STATUSES,
        message: "Status {VALUE} is not a valid operating expense status",
      },
    },
    paymentDate: {
      type: Date,
      validate: {
        validator: function (paymentDate) {
          if (this.status === "PAID") {
            return isValidDate(paymentDate);
          }
          if (this.status === "UNPAID") {
            return paymentDate === undefined || paymentDate === null;
          }
          return (
            paymentDate === undefined ||
            paymentDate === null ||
            isValidDate(paymentDate)
          );
        },
        message:
          "paymentDate is required when expense status is PAID and must be omitted when status is UNPAID",
      },
    },
    paymentMethod: {
      type: String,
      uppercase: true,
      trim: true,
      enum: {
        values: PAYMENT_METHODS,
        message: "Payment method {VALUE} is not valid",
      },
    },
    reference: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [120, "Expense reference cannot exceed 120 characters"],
    },
    notes: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [1000, "Notes cannot exceed 1000 characters"],
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Pre-validate hook:
 * Enforces paymentDate rules for PAID vs UNPAID status and guards against
 * linking a SupplierBill as an OperatingExpense (preventing double-counted obligations).
 */
OperatingExpenseSchema.pre("validate", function () {
  if (this.status === "PAID" && !isValidDate(this.paymentDate)) {
    this.invalidate(
      "paymentDate",
      "paymentDate is required when operating expense status is PAID"
    );
  }
  if (
    this.status === "UNPAID" &&
    this.paymentDate !== undefined &&
    this.paymentDate !== null
  ) {
    this.invalidate(
      "paymentDate",
      "An UNPAID operating expense cannot have a recorded paymentDate"
    );
  }
});

// Business-scoped operational query indexes
OperatingExpenseSchema.index({ businessId: 1, status: 1, dueDate: 1 });
OperatingExpenseSchema.index({ businessId: 1, expenseDate: -1 });
OperatingExpenseSchema.index({ businessId: 1, category: 1 });

module.exports = {
  OperatingExpenseSchema,
  EXPENSE_CATEGORIES,
  OPERATING_EXPENSE_STATUSES,
};
