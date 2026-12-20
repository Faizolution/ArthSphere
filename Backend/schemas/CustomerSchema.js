const mongoose = require("mongoose");
const { Schema } = mongoose;
const {
  isValidOptionalEmail,
  isValidOptionalGstin,
} = require("../utils/monetary");

/**
 * Normalize optional string: trims whitespace and converts empty strings to undefined
 * so optional fields are cleanly omitted rather than stored as blank strings.
 */
function normalizeOptionalString(val) {
  if (val === undefined || val === null) return undefined;
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeOptionalEmail(val) {
  if (val === undefined || val === null) return undefined;
  if (typeof val !== "string") return val;
  const normalized = val.trim().toLowerCase();
  return normalized.length > 0 ? normalized : undefined;
}

function normalizeOptionalUppercase(val) {
  if (val === undefined || val === null) return undefined;
  if (typeof val !== "string") return val;
  const normalized = val.trim().toUpperCase();
  return normalized.length > 0 ? normalized : undefined;
}

const CustomerSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: [true, "Business ID is required for customer record"],
      index: true,
    },
    name: {
      type: String,
      required: [true, "Customer name is required"],
      trim: true,
      minlength: [1, "Customer name cannot be empty"],
      maxlength: [150, "Customer name cannot exceed 150 characters"],
    },
    contactPerson: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [120, "Contact person name cannot exceed 120 characters"],
    },
    email: {
      type: String,
      set: normalizeOptionalEmail,
      maxlength: [254, "Email address cannot exceed 254 characters"],
      validate: {
        validator: isValidOptionalEmail,
        message: "Please provide a valid customer email address",
      },
    },
    phone: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [30, "Phone number cannot exceed 30 characters"],
    },
    gstin: {
      type: String,
      set: normalizeOptionalUppercase,
      maxlength: [15, "GSTIN cannot exceed 15 characters"],
      validate: {
        validator: isValidOptionalGstin,
        message:
          "Please provide a valid 15-character Indian GSTIN (e.g. 27AAPFU0939F1ZV)",
      },
    },
    address: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [500, "Address cannot exceed 500 characters"],
    },
    city: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [100, "City cannot exceed 100 characters"],
    },
    state: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [100, "State cannot exceed 100 characters"],
    },
    postalCode: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [20, "Postal code cannot exceed 20 characters"],
    },
    notes: {
      type: String,
      set: normalizeOptionalString,
      maxlength: [1000, "Notes cannot exceed 1000 characters"],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Business-scoped query indexes (email is intentionally NOT globally unique)
CustomerSchema.index({ businessId: 1, isActive: 1 });
CustomerSchema.index({ businessId: 1, name: 1 });

// Business-scoped partial unique index on GSTIN when provided
CustomerSchema.index(
  { businessId: 1, gstin: 1 },
  {
    unique: true,
    partialFilterExpression: { gstin: { $type: "string" } },
  }
);

module.exports = { CustomerSchema };
