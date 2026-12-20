const mongoose = require("mongoose");
const {
  SUPPORTED_CURRENCIES,
  MONETARY_UNITS,
  isIntegerMinorUnits,
  isNonNegativeMinorUnits,
  isValidOptionalGstin,
} = require("../utils/monetary");

const BusinessSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Business name is required"],
      trim: true,
      minlength: [2, "Business name must be at least 2 characters"],
      maxlength: [100, "Business name cannot exceed 100 characters"],
    },
    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      trim: true,
      enum: {
        values: SUPPORTED_CURRENCIES,
        message: "Currency {VALUE} is not currently supported",
      },
    },
    monetaryUnit: {
      type: String,
      default: "PAISE",
      uppercase: true,
      trim: true,
      enum: {
        values: MONETARY_UNITS,
        message: "monetaryUnit {VALUE} is not valid",
      },
    },
    openingCashBalance: {
      type: Number,
      default: 0,
      validate: {
        validator: isIntegerMinorUnits,
        message:
          "openingCashBalance must be an exact integer in minor currency units (paise)",
      },
    },
    balanceAsOfDate: {
      type: Date,
      default: Date.now,
    },
    safetyThreshold: {
      type: Number,
      default: 5000000, // ₹50,000.00 in integer paise (50,000 * 100)
      min: [0, "Safety threshold cannot be negative"],
      validate: {
        validator: isNonNegativeMinorUnits,
        message:
          "safetyThreshold must be a non-negative integer in minor currency units (paise)",
      },
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [15, "GSTIN cannot exceed 15 characters"],
      validate: {
        validator: isValidOptionalGstin,
        message:
          "Please provide a valid 15-character Indian GSTIN (e.g. 27AAPFU0939F1ZV)",
      },
    },
    stateCode: {
      type: String,
      trim: true,
      match: [/^[0-9]{2}$/, "GST stateCode must be a 2-digit numeric code"],
    },
    upiVpa: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [100, "UPI VPA cannot exceed 100 characters"],
      match: [
        /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/,
        "Please provide a valid UPI ID (e.g. business@okicici)",
      ],
    },
  },
  {
    timestamps: true,
  }
);

BusinessSchema.pre("validate", function () {
  if (typeof this.gstin === "string") {
    const trimmed = this.gstin.trim().toUpperCase();
    this.gstin = trimmed.length > 0 ? trimmed : undefined;
    if (this.gstin && !this.stateCode) {
      this.stateCode = this.gstin.slice(0, 2);
    }
  }
  if (typeof this.stateCode === "string" && this.stateCode.trim() === "") {
    this.stateCode = undefined;
  }
  if (typeof this.upiVpa === "string" && this.upiVpa.trim() === "") {
    this.upiVpa = undefined;
  }
});

module.exports = { BusinessSchema };
