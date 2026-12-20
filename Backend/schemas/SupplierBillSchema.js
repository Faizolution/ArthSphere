const mongoose = require("mongoose");
const { Schema } = mongoose;
const {
  SUPPORTED_CURRENCIES,
  isNonNegativeMinorUnits,
  isPositiveQuantity,
  isValidDate,
  calculateLineItemTotal,
} = require("../utils/monetary");

const SUPPLIER_BILL_STATUSES = [
  "DRAFT",
  "RECEIVED",
  "PARTIALLY_PAID",
  "PAID",
  "CANCELLED",
];

function normalizeOptionalBillNumber(val) {
  if (typeof val !== "string") return val;
  const normalized = val.trim().toUpperCase();
  return normalized.length > 0 ? normalized : undefined;
}

const SupplierBillLineItemSchema = new Schema(
  {
    description: {
      type: String,
      required: [true, "Bill line item description is required"],
      trim: true,
      minlength: [1, "Bill line item description cannot be empty"],
      maxlength: [300, "Bill line item description cannot exceed 300 characters"],
    },
    quantity: {
      type: Number,
      required: [true, "Bill line item quantity is required"],
      validate: {
        validator: isPositiveQuantity,
        message:
          "Bill line item quantity must be a strictly positive finite number (max 4 decimal places)",
      },
    },
    unitPrice: {
      type: Number,
      required: [true, "Bill line item unitPrice (in minor units/paise) is required"],
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "Bill line item unitPrice must be a non-negative integer in minor currency units (paise)",
      },
    },
    amount: {
      type: Number,
      validate: {
        validator: function (v) {
          return v === undefined || isNonNegativeMinorUnits(v);
        },
        message:
          "Bill line item amount must be a non-negative integer in minor currency units (paise)",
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

const SupplierBillSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: [true, "Business ID is required for supplier bill"],
      index: true,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: "Supplier",
      required: [true, "Supplier ID is required for supplier bill"],
      index: true,
    },
    billNumber: {
      type: String,
      set: normalizeOptionalBillNumber,
      maxlength: [64, "Supplier bill number cannot exceed 64 characters"],
    },
    issueDate: {
      type: Date,
      required: [true, "Supplier bill issueDate is required"],
      validate: {
        validator: isValidDate,
        message: "Valid issueDate is required",
      },
    },
    dueDate: {
      type: Date,
      required: [true, "Supplier bill dueDate is required"],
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
          message: "Supplier bill dueDate cannot be earlier than issueDate",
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
      type: [SupplierBillLineItemSchema],
      required: [true, "Supplier bill must contain at least one line item"],
      validate: {
        validator: function (items) {
          return Array.isArray(items) && items.length > 0;
        },
        message: "Supplier bill must contain at least one line item",
      },
    },
    subtotal: {
      type: Number,
      required: [true, "Supplier bill subtotal is required"],
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "Subtotal must be a non-negative integer in minor currency units (paise)",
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
      required: [true, "Supplier bill totalAmount is required"],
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
        values: SUPPLIER_BILL_STATUSES,
        message: "Status {VALUE} is not a valid supplier bill status",
      },
      default: "DRAFT",
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, "Notes cannot exceed 1000 characters"],
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Pre-validate hook:
 * Derives and enforces authoritative server-side line-item amounts, subtotal, and totalAmount
 * in integer minor units (paise). Rejects tampered client-provided totals.
 */
SupplierBillSchema.pre("validate", function () {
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
      `Supplier bill subtotal (${this.subtotal}) does not match sum of line items (${computedSubtotal})`
    );
  }

  const tax = isNonNegativeMinorUnits(this.taxAmount) ? this.taxAmount : 0;
  const computedTotal = computedSubtotal + tax;

  if (this.totalAmount === undefined || this.totalAmount === null) {
    this.totalAmount = computedTotal;
  } else if (this.totalAmount !== computedTotal) {
    this.invalidate(
      "totalAmount",
      `Supplier bill totalAmount (${this.totalAmount}) must equal subtotal (${computedSubtotal}) + taxAmount (${tax})`
    );
  }
});

// Compound unique index per (businessId, supplierId, billNumber) when billNumber is provided.
// Partial filter expression ensures multiple bills without a supplier reference number do not collide.
SupplierBillSchema.index(
  { businessId: 1, supplierId: 1, billNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { billNumber: { $type: "string" } },
  }
);

// Business-scoped operational query indexes
SupplierBillSchema.index({ businessId: 1, status: 1, dueDate: 1 });
SupplierBillSchema.index({ businessId: 1, supplierId: 1, issueDate: -1 });

module.exports = {
  SupplierBillSchema,
  SupplierBillLineItemSchema,
  SUPPLIER_BILL_STATUSES,
};
