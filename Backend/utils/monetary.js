const mongoose = require("mongoose");

/**
 * Supported ISO 4217 currency codes for ArthSphere businesses and ledgers.
 */
const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP"];

/**
 * Standard payment methods across receipts, bill payments, and operating expenses.
 */
const PAYMENT_METHODS = [
  "CASH",
  "BANK_TRANSFER",
  "UPI",
  "CHEQUE",
  "CARD",
  "OTHER",
];

/**
 * Minor unit multiplier for 2-decimal currencies (e.g., 1 INR = 100 Paise).
 * All monetary amounts in Phase 2A financial models are stored as exact
 * safe integers in minor units (paise/cents) to eliminate IEEE-754 floating-point drift.
 */
const MINOR_UNIT_MULTIPLIER = 100;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Validates that a value is a non-negative safe integer (>= 0) representing minor currency units (paise).
 */
function isNonNegativeMinorUnits(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

/**
 * Validates that a value is a strictly positive safe integer (> 0) representing minor currency units (paise).
 */
function isPositiveMinorUnits(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

/**
 * Validates that a quantity is a strictly positive finite number (> 0) with at most 4 decimal places.
 */
function isPositiveQuantity(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return false;
  }
  // Guard against excessive floating-point precision in quantities (max 4 decimal places)
  const scaled = Math.round(value * 10000);
  return Math.abs(value * 10000 - scaled) < 1e-6;
}

/**
 * Validates optional email strings: passes if null/undefined/empty, otherwise checks EMAIL_REGEX.
 */
function isValidOptionalEmail(value) {
  if (value === undefined || value === null || value === "") {
    return true;
  }
  return typeof value === "string" && EMAIL_REGEX.test(value.trim());
}

/**
 * Validates optional Indian GSTIN (15-character alphanumeric tax identifier).
 */
function isValidOptionalGstin(value) {
  if (value === undefined || value === null || value === "") {
    return true;
  }
  return (
    typeof value === "string" &&
    GSTIN_REGEX.test(value.trim().toUpperCase())
  );
}

/**
 * Validates that a value is a valid Date object and not NaN.
 */
function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/**
 * Validates that an ObjectId reference is a non-empty, valid Mongoose ObjectId.
 */
function isValidObjectId(value) {
  if (!value) return false;
  if (value instanceof mongoose.Types.ObjectId) {
    return true;
  }
  if (typeof value === "string") {
    return (
      /^[0-9a-fA-F]{24}$/.test(value) &&
      mongoose.Types.ObjectId.isValid(value)
    );
  }
  return false;
}

/**
 * Calculates the exact integer minor-unit total for a single line item.
 * @param {number} quantity - Positive finite quantity
 * @param {number} unitPriceMinor - Non-negative integer unit price in minor units (paise)
 * @returns {number} Exact integer minor units (rounded to nearest paisa)
 */
function calculateLineItemTotal(quantity, unitPriceMinor) {
  if (!isPositiveQuantity(quantity) || !isNonNegativeMinorUnits(unitPriceMinor)) {
    throw new Error(
      "Invalid line item quantity or unitPrice for monetary calculation"
    );
  }
  const total = Math.round(quantity * unitPriceMinor);
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error("Line item total exceeds safe integer bounds");
  }
  return total;
}

/**
 * Computes authoritative document totals (subtotal, discountAmount, taxAmount, totalAmount) in integer minor units.
 * @param {Array<{quantity: number, unitPrice: number}>} lineItems
 * @param {number} [taxAmountMinor=0]
 * @param {number} [discountAmountMinor=0]
 * @returns {{ subtotal: number, discountAmount: number, taxAmount: number, totalAmount: number, lineItemAmounts: number[] }}
 */
function computeDocumentTotals(
  lineItems,
  taxAmountMinor = 0,
  discountAmountMinor = 0
) {
  if (!Array.isArray(lineItems) || lineItems.length === 0) {
    throw new Error("At least one line item is required to compute totals");
  }
  if (!isNonNegativeMinorUnits(taxAmountMinor)) {
    throw new Error("taxAmount must be a non-negative integer in minor units");
  }
  if (!isNonNegativeMinorUnits(discountAmountMinor)) {
    throw new Error(
      "discountAmount must be a non-negative integer in minor units"
    );
  }

  let subtotal = 0;
  const lineItemAmounts = [];

  for (const item of lineItems) {
    const itemTotal = calculateLineItemTotal(item.quantity, item.unitPrice);
    lineItemAmounts.push(itemTotal);
    subtotal += itemTotal;
    if (!Number.isSafeInteger(subtotal)) {
      throw new Error("Subtotal exceeds safe integer bounds");
    }
  }

  if (discountAmountMinor > subtotal) {
    throw new Error(
      `discountAmount (${discountAmountMinor}) cannot exceed subtotal (${subtotal})`
    );
  }

  const totalAmount = subtotal - discountAmountMinor + taxAmountMinor;
  if (!Number.isSafeInteger(totalAmount) || totalAmount < 0) {
    throw new Error("Total amount exceeds safe integer bounds");
  }

  return {
    subtotal,
    discountAmount: discountAmountMinor,
    taxAmount: taxAmountMinor,
    totalAmount,
    lineItemAmounts,
  };
}

/**
 * Converts a major currency value (e.g. Rupees) into integer minor units (e.g. Paise).
 * Accepts numbers or numeric strings with up to 2 decimal places.
 */
function rupeesToPaise(rupees) {
  if (typeof rupees !== "number" || !Number.isFinite(rupees)) {
    throw new Error("Major currency amount must be a finite number");
  }
  return Math.round(rupees * MINOR_UNIT_MULTIPLIER);
}

/**
 * Converts integer minor units (e.g. Paise) to major currency value (e.g. Rupees) for display.
 */
function paiseToRupees(paise) {
  if (!Number.isSafeInteger(paise)) {
    throw new Error("Minor unit amount must be a safe integer");
  }
  return paise / MINOR_UNIT_MULTIPLIER;
}

/**
 * Allowed monetary unit descriptors for BusinessSchema compatibility.
 * - "PAISE": Authoritative integer minor units (1 INR = 100 paise).
 * - "MAJOR_LEGACY": Legacy pre-Phase-2B records stored in major currency units (rupees).
 */
const MONETARY_UNITS = ["PAISE", "MAJOR_LEGACY"];

/**
 * Validates that a signed monetary balance (such as openingCashBalance) is a finite safe integer in minor units.
 */
function isIntegerMinorUnits(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isSafeInteger(value)
  );
}

/**
 * Explicit boundary resolver for Business monetary fields (openingCashBalance, safetyThreshold).
 * Never silently reinterprets legacy major-unit records as paise.
 *
 * @param {Object} businessDoc - Business document or plain object
 * @param {Object} [options]
 * @param {boolean} [options.allowAutoConvertLegacy=false] - If true, explicitly converts MAJOR_LEGACY to paise using MINOR_UNIT_MULTIPLIER
 * @returns {{ openingCashBalancePaise: number, safetyThresholdPaise: number, monetaryUnit: string, convertedFromLegacy: boolean }}
 */
function resolveBusinessMonetaryAmounts(businessDoc, options = {}) {
  if (!businessDoc || typeof businessDoc !== "object") {
    throw new Error("Valid business document is required to resolve monetary amounts");
  }

  const unit = businessDoc.monetaryUnit || "MAJOR_LEGACY";
  const rawOpening =
    typeof businessDoc.openingCashBalance === "number"
      ? businessDoc.openingCashBalance
      : 0;
  const rawThreshold =
    typeof businessDoc.safetyThreshold === "number"
      ? businessDoc.safetyThreshold
      : 0;

  if (unit === "PAISE") {
    if (!isIntegerMinorUnits(rawOpening) || !isNonNegativeMinorUnits(rawThreshold)) {
      throw new Error(
        "Business marked as PAISE contains non-integer or invalid monetary values"
      );
    }
    return {
      openingCashBalancePaise: rawOpening,
      safetyThresholdPaise: rawThreshold,
      monetaryUnit: "PAISE",
      convertedFromLegacy: false,
    };
  }

  if (unit === "MAJOR_LEGACY") {
    if (!options.allowAutoConvertLegacy) {
      const err = new Error(
        "Legacy major-unit business record detected. Explicit conversion via convertLegacyBusinessToPaise() is required before paise calculations."
      );
      err.code = "LEGACY_MONETARY_UNIT_CONVERSION_REQUIRED";
      throw err;
    }
    return {
      openingCashBalancePaise: rupeesToPaise(rawOpening),
      safetyThresholdPaise: rupeesToPaise(rawThreshold),
      monetaryUnit: "PAISE",
      convertedFromLegacy: true,
    };
  }

  throw new Error(`Unsupported business monetaryUnit: ${unit}`);
}

/**
 * Explicitly converts a legacy major-unit Business document's monetary fields into integer paise.
 * Mutates the document fields in-place and sets monetaryUnit = "PAISE".
 */
function convertLegacyBusinessToPaise(businessDoc) {
  if (!businessDoc || typeof businessDoc !== "object") {
    throw new Error("Valid business document is required");
  }
  if (businessDoc.monetaryUnit === "PAISE") {
    return businessDoc;
  }

  const openingMajor =
    typeof businessDoc.openingCashBalance === "number"
      ? businessDoc.openingCashBalance
      : 0;
  const thresholdMajor =
    typeof businessDoc.safetyThreshold === "number"
      ? businessDoc.safetyThreshold
      : 0;

  businessDoc.openingCashBalance = rupeesToPaise(openingMajor);
  businessDoc.safetyThreshold = rupeesToPaise(thresholdMajor);
  businessDoc.monetaryUnit = "PAISE";
  return businessDoc;
}

module.exports = {
  SUPPORTED_CURRENCIES,
  PAYMENT_METHODS,
  MINOR_UNIT_MULTIPLIER,
  MONETARY_UNITS,
  EMAIL_REGEX,
  GSTIN_REGEX,
  isIntegerMinorUnits,
  isNonNegativeMinorUnits,
  isPositiveMinorUnits,
  isPositiveQuantity,
  isValidOptionalEmail,
  isValidOptionalGstin,
  isValidDate,
  isValidObjectId,
  calculateLineItemTotal,
  computeDocumentTotals,
  rupeesToPaise,
  paiseToRupees,
  resolveBusinessMonetaryAmounts,
  convertLegacyBusinessToPaise,
};
