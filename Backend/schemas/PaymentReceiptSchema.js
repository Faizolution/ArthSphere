const mongoose = require("mongoose");
const { Schema } = mongoose;
const {
  PAYMENT_METHODS,
  isPositiveMinorUnits,
  isValidDate,
} = require("../utils/monetary");

function normalizeOptionalString(val) {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const PaymentReceiptSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: [true, "Business ID is required for payment receipt"],
      index: true,
    },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      required: [true, "Invoice ID is required for payment receipt"],
      index: true,
    },
    amount: {
      type: Number,
      required: [true, "Receipt amount (in minor units/paise) is required"],
      validate: {
        validator: isPositiveMinorUnits,
        message:
          "Receipt amount must be a strictly positive integer in minor currency units (paise)",
      },
    },
    paymentDate: {
      type: Date,
      required: [true, "Payment date is required"],
      validate: {
        validator: isValidDate,
        message: "Valid paymentDate is required",
      },
    },
    method: {
      type: String,
      uppercase: true,
      trim: true,
      default: "BANK_TRANSFER",
      enum: {
        values: PAYMENT_METHODS,
        message: "Payment method {VALUE} is not valid",
      },
    },
    reference: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [120, "Payment reference cannot exceed 120 characters"],
    },
    idempotencyKey: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [120, "Idempotency key cannot exceed 120 characters"],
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

// Business-scoped query indexes (supports multiple partial receipts per invoice)
PaymentReceiptSchema.index({ businessId: 1, invoiceId: 1, paymentDate: -1 });
PaymentReceiptSchema.index({ businessId: 1, paymentDate: -1 });

// Partial unique index for business-scoped idempotency keys
PaymentReceiptSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  }
);

// Partial unique index preventing duplicate payment references on the same invoice
PaymentReceiptSchema.index(
  { businessId: 1, invoiceId: 1, reference: 1 },
  {
    unique: true,
    partialFilterExpression: { reference: { $type: "string" } },
  }
);

module.exports = { PaymentReceiptSchema, PAYMENT_METHODS };
