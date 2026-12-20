const mongoose = require("mongoose");
const { Schema } = mongoose;
const {
  SUPPORTED_CURRENCIES,
  isNonNegativeMinorUnits,
  isPositiveQuantity,
  isValidDate,
  calculateLineItemTotal,
} = require("../utils/monetary");

const INVOICE_STATUSES = [
  "DRAFT",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "CANCELLED",
];

const InvoiceLineItemSchema = new Schema(
  {
    description: {
      type: String,
      required: [true, "Line item description is required"],
      trim: true,
      minlength: [1, "Line item description cannot be empty"],
      maxlength: [300, "Line item description cannot exceed 300 characters"],
    },
    quantity: {
      type: Number,
      required: [true, "Line item quantity is required"],
      validate: {
        validator: isPositiveQuantity,
        message:
          "Line item quantity must be a strictly positive finite number (max 4 decimal places)",
      },
    },
    unitPrice: {
      type: Number,
      required: [true, "Line item unitPrice (in minor units/paise) is required"],
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "Line item unitPrice must be a non-negative integer in minor currency units (paise)",
      },
    },
    amount: {
      type: Number,
      validate: {
        validator: function (v) {
          return v === undefined || isNonNegativeMinorUnits(v);
        },
        message:
          "Line item amount must be a non-negative integer in minor currency units (paise)",
      },
    },
    hsnSac: {
      type: String,
      trim: true,
      maxlength: [16, "HSN/SAC code cannot exceed 16 characters"],
    },
    gstRateBps: {
      type: Number,
      validate: {
        validator: function (v) {
          return (
            v === undefined ||
            (Number.isInteger(v) && v >= 0 && v <= 2800)
          );
        },
        message: "gstRateBps must be an integer between 0 and 2800 basis points",
      },
    },
  },
  { _id: false }
);

const InvoiceSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: [true, "Business ID is required for invoice"],
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: [true, "Customer ID is required for invoice"],
      index: true,
    },
    invoiceNumber: {
      type: String,
      required: [true, "Invoice number is required"],
      trim: true,
      uppercase: true,
      minlength: [1, "Invoice number cannot be empty"],
      maxlength: [64, "Invoice number cannot exceed 64 characters"],
    },
    issueDate: {
      type: Date,
      required: [true, "Invoice issueDate is required"],
      validate: {
        validator: isValidDate,
        message: "Valid issueDate is required",
      },
    },
    dueDate: {
      type: Date,
      required: [true, "Invoice dueDate is required"],
      validate: [
        {
          validator: isValidDate,
          message: "Valid dueDate is required",
        },
        {
          validator: function (dueDate) {
            if (!isValidDate(dueDate) || !isValidDate(this.issueDate)) {
              return true;
            }
            return dueDate.getTime() >= this.issueDate.getTime();
          },
          message: "Invoice dueDate cannot be earlier than issueDate",
        },
      ],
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
    lineItems: {
      type: [InvoiceLineItemSchema],
      required: [true, "Invoice must contain at least one line item"],
      validate: {
        validator: function (items) {
          return Array.isArray(items) && items.length > 0;
        },
        message: "Invoice must contain at least one line item",
      },
    },
    subtotal: {
      type: Number,
      required: [true, "Invoice subtotal is required"],
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "Subtotal must be a non-negative integer in minor currency units (paise)",
      },
    },
    discountAmount: {
      type: Number,
      required: true,
      default: 0,
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "discountAmount must be a non-negative integer in minor currency units (paise)",
      },
    },
    taxAmount: {
      type: Number,
      required: true,
      default: 0,
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "taxAmount must be a non-negative integer in minor currency units (paise)",
      },
    },
    totalAmount: {
      type: Number,
      required: [true, "Invoice totalAmount is required"],
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "totalAmount must be a non-negative integer in minor currency units (paise)",
      },
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: INVOICE_STATUSES,
        message: "Status {VALUE} is not a valid invoice status",
      },
      default: "DRAFT",
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, "Notes cannot exceed 1000 characters"],
    },
    paymentLinkId: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    paymentLinkUrl: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    paymentLinkStatus: {
      type: String,
      trim: true,
      maxlength: 40,
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Pre-validate hook:
 * Derives and enforces authoritative server-side line-item amounts, subtotal, discountAmount,
 * and totalAmount in integer minor units (paise). Rejects tampered client-provided totals.
 */
InvoiceSchema.pre("validate", function () {
  if (!Array.isArray(this.lineItems) || this.lineItems.length === 0) {
    return;
  }

  let computedSubtotal = 0;
  for (let i = 0; i < this.lineItems.length; i++) {
    const item = this.lineItems[i];
    if (
      !item ||
      !isPositiveQuantity(item.quantity) ||
      !isNonNegativeMinorUnits(item.unitPrice)
    ) {
      return;
    }
    const lineAmount = calculateLineItemTotal(item.quantity, item.unitPrice);
    if (item.amount !== undefined && item.amount !== lineAmount) {
      this.invalidate(
        `lineItems.${i}.amount`,
        `Line item amount (${item.amount}) does not match quantity * unitPrice (${lineAmount})`
      );
      return;
    }
    item.amount = lineAmount;
    computedSubtotal += lineAmount;
  }

  if (this.subtotal === undefined || this.subtotal === null) {
    this.subtotal = computedSubtotal;
  } else if (this.subtotal !== computedSubtotal) {
    this.invalidate(
      "subtotal",
      `Invoice subtotal (${this.subtotal}) does not match sum of line items (${computedSubtotal})`
    );
  }

  const discount = isNonNegativeMinorUnits(this.discountAmount)
    ? this.discountAmount
    : 0;
  if (discount > computedSubtotal) {
    this.invalidate(
      "discountAmount",
      `Invoice discountAmount (${discount}) cannot exceed subtotal (${computedSubtotal})`
    );
    return;
  }

  const tax = isNonNegativeMinorUnits(this.taxAmount) ? this.taxAmount : 0;
  const computedTotal = computedSubtotal - discount + tax;

  if (this.totalAmount === undefined || this.totalAmount === null) {
    this.totalAmount = computedTotal;
  } else if (this.totalAmount !== computedTotal) {
    this.invalidate(
      "totalAmount",
      `Invoice totalAmount (${this.totalAmount}) must equal subtotal (${computedSubtotal}) - discountAmount (${discount}) + taxAmount (${tax})`
    );
  }
});

// Business-scoped unique constraint on invoiceNumber
InvoiceSchema.index({ businessId: 1, invoiceNumber: 1 }, { unique: true });

// Business-scoped operational query indexes
InvoiceSchema.index({ businessId: 1, status: 1, dueDate: 1 });
InvoiceSchema.index({ businessId: 1, customerId: 1, issueDate: -1 });

module.exports = {
  InvoiceSchema,
  InvoiceLineItemSchema,
  INVOICE_STATUSES,
};
