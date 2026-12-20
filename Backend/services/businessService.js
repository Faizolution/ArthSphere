const { BusinessModel } = require("../model/BusinessModel");
const {
  BusinessMembershipModel,
} = require("../model/BusinessMembershipModel");
const {
  SUPPORTED_CURRENCIES,
  isIntegerMinorUnits,
  isNonNegativeMinorUnits,
  isValidOptionalGstin,
  resolveBusinessMonetaryAmounts,
  convertLegacyBusinessToPaise,
} = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");
const {
  assertAllowedBodyKeys,
  parseDateInput,
} = require("../utils/queryHelpers");
const {
  checkTransactionSupport,
  executeInTransaction,
} = require("../utils/transactionManager");
const { assertValidBusinessId } = require("./businessIntegrityService");
const { emitBusinessEvent } = require("./eventBusService");

const WRITABLE_BUSINESS_FIELDS = new Set([
  "name",
  "currency",
  "openingCashBalance",
  "balanceAsOfDate",
  "safetyThreshold",
  "gstin",
  "stateCode",
  "upiVpa",
]);

const IMMUTABLE_BUSINESS_FIELDS = new Set([
  "_id",
  "id",
  "monetaryUnit",
  "createdAt",
  "updatedAt",
  "__v",
]);

function formatBusiness(businessDoc) {
  let resolvedMonetary = null;
  let requiresLegacyConversion = false;
  try {
    resolvedMonetary = resolveBusinessMonetaryAmounts(businessDoc);
  } catch (err) {
    if (err.code === "LEGACY_MONETARY_UNIT_CONVERSION_REQUIRED") {
      requiresLegacyConversion = true;
    } else {
      throw err;
    }
  }

  return {
    id: businessDoc._id,
    name: businessDoc.name,
    currency: businessDoc.currency,
    monetaryUnit: businessDoc.monetaryUnit || "MAJOR_LEGACY",
    openingCashBalance: resolvedMonetary
      ? resolvedMonetary.openingCashBalancePaise
      : businessDoc.openingCashBalance,
    balanceAsOfDate: businessDoc.balanceAsOfDate,
    safetyThreshold: resolvedMonetary
      ? resolvedMonetary.safetyThresholdPaise
      : businessDoc.safetyThreshold,
    gstin: businessDoc.gstin || null,
    stateCode: businessDoc.stateCode || null,
    upiVpa: businessDoc.upiVpa || null,
    requiresLegacyConversion,
    createdAt: businessDoc.createdAt,
    updatedAt: businessDoc.updatedAt,
  };
}

/**
 * Lists all businesses the authenticated user belongs to (lean query).
 */
async function listUserBusinesses({ userId }) {
  const memberships = await BusinessMembershipModel.find({ userId })
    .populate("businessId")
    .lean();

  return memberships
    .filter((m) => m.businessId)
    .map((m) => ({
      ...formatBusiness(m.businessId),
      role: m.role,
      joinedAt: m.createdAt,
    }));
}

/**
 * Creates a new Business and assigns the requesting user as OWNER atomically.
 */
async function createBusinessForUser({ userId, body }) {
  assertAllowedBodyKeys(body, WRITABLE_BUSINESS_FIELDS, IMMUTABLE_BUSINESS_FIELDS);

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 100) {
    throw new ServiceError(
      "Business name must be between 2 and 100 characters.",
      "VALIDATION_FAILED",
      400,
      { field: "name" }
    );
  }

  const currency = body.currency
    ? String(body.currency).trim().toUpperCase()
    : "INR";
  if (!SUPPORTED_CURRENCIES.includes(currency)) {
    throw new ServiceError(
      `Unsupported currency '${currency}'.`,
      "INVALID_CURRENCY",
      400,
      { field: "currency" }
    );
  }

  const openingCashBalance =
    body.openingCashBalance !== undefined ? body.openingCashBalance : 0;
  if (!isIntegerMinorUnits(openingCashBalance)) {
    throw new ServiceError(
      "openingCashBalance must be an exact integer in minor currency units (paise).",
      "INVALID_MONETARY_AMOUNT",
      400,
      { field: "openingCashBalance" }
    );
  }

  const safetyThreshold =
    body.safetyThreshold !== undefined ? body.safetyThreshold : 5000000;
  if (!isNonNegativeMinorUnits(safetyThreshold)) {
    throw new ServiceError(
      "safetyThreshold must be a non-negative integer in minor currency units (paise).",
      "INVALID_MONETARY_AMOUNT",
      400,
      { field: "safetyThreshold" }
    );
  }

  if (body.gstin !== undefined && !isValidOptionalGstin(body.gstin)) {
    throw new ServiceError(
      "Please provide a valid 15-character Indian GSTIN.",
      "INVALID_GSTIN",
      400,
      { field: "gstin" }
    );
  }

  const payload = {
    name,
    currency,
    monetaryUnit: "PAISE",
    openingCashBalance,
    balanceAsOfDate: body.balanceAsOfDate
      ? parseDateInput(body.balanceAsOfDate, "balanceAsOfDate")
      : new Date(),
    safetyThreshold,
    ...(body.gstin ? { gstin: String(body.gstin).trim().toUpperCase() } : {}),
    ...(body.stateCode ? { stateCode: String(body.stateCode).trim() } : {}),
  };

  const txSupport = await checkTransactionSupport();
  if (txSupport.supported) {
    return executeInTransaction(async (session) => {
      const [business] = await BusinessModel.create([payload], { session });
      const [membership] = await BusinessMembershipModel.create(
        [{ userId, businessId: business._id, role: "OWNER" }],
        { session }
      );
      return {
        ...formatBusiness(business),
        role: membership.role,
      };
    });
  }

  const business = await BusinessModel.create(payload);
  try {
    const membership = await BusinessMembershipModel.create({
      userId,
      businessId: business._id,
      role: "OWNER",
    });
    return {
      ...formatBusiness(business),
      role: membership.role,
    };
  } catch (err) {
    await BusinessModel.deleteOne({ _id: business._id }).catch(() => {});
    throw err;
  }
}

/**
 * Updates settings for the currently scoped Business.
 */
async function updateCurrentBusiness({ businessId, body }) {
  assertValidBusinessId(businessId);
  assertAllowedBodyKeys(
    body,
    WRITABLE_BUSINESS_FIELDS,
    IMMUTABLE_BUSINESS_FIELDS,
    { requireNonEmpty: true }
  );

  const business = await BusinessModel.findById(businessId);
  if (!business) {
    throw new ServiceError("Business not found.", "BUSINESS_NOT_FOUND", 404);
  }

  if (body.name !== undefined) {
    const trimmed = typeof body.name === "string" ? body.name.trim() : "";
    if (trimmed.length < 2 || trimmed.length > 100) {
      throw new ServiceError(
        "Business name must be between 2 and 100 characters.",
        "VALIDATION_FAILED",
        400,
        { field: "name" }
      );
    }
    business.name = trimmed;
  }

  if (body.currency !== undefined) {
    const cur = String(body.currency).trim().toUpperCase();
    if (!SUPPORTED_CURRENCIES.includes(cur)) {
      throw new ServiceError(
        `Unsupported currency '${cur}'.`,
        "INVALID_CURRENCY",
        400,
        { field: "currency" }
      );
    }
    business.currency = cur;
  }

  if (body.openingCashBalance !== undefined) {
    if (!isIntegerMinorUnits(body.openingCashBalance)) {
      throw new ServiceError(
        "openingCashBalance must be an exact integer in minor units (paise).",
        "INVALID_MONETARY_AMOUNT",
        400,
        { field: "openingCashBalance" }
      );
    }
    business.openingCashBalance = body.openingCashBalance;
  }

  if (body.safetyThreshold !== undefined) {
    if (!isNonNegativeMinorUnits(body.safetyThreshold)) {
      throw new ServiceError(
        "safetyThreshold must be a non-negative integer in minor units (paise).",
        "INVALID_MONETARY_AMOUNT",
        400,
        { field: "safetyThreshold" }
      );
    }
    business.safetyThreshold = body.safetyThreshold;
  }

  if (body.balanceAsOfDate !== undefined) {
    business.balanceAsOfDate = parseDateInput(
      body.balanceAsOfDate,
      "balanceAsOfDate"
    );
  }

  if (body.gstin !== undefined) {
    if (!isValidOptionalGstin(body.gstin)) {
      throw new ServiceError(
        "Please provide a valid 15-character Indian GSTIN.",
        "INVALID_GSTIN",
        400,
        { field: "gstin" }
      );
    }
    business.gstin = body.gstin ? String(body.gstin).trim().toUpperCase() : undefined;
    if (business.gstin && body.stateCode === undefined) {
      business.stateCode = business.gstin.slice(0, 2);
    }
  }

  if (body.stateCode !== undefined) {
    const sc = body.stateCode === null ? "" : String(body.stateCode).trim();
    if (sc && !/^[0-9]{2}$/.test(sc)) {
      throw new ServiceError(
        "GST stateCode must be a 2-digit numeric code.",
        "INVALID_STATE_CODE",
        400,
        { field: "stateCode" }
      );
    }
    business.stateCode = sc || undefined;
  }

  if (body.upiVpa !== undefined) {
    const vpa = body.upiVpa === null ? "" : String(body.upiVpa).trim().toLowerCase();
    if (vpa && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/.test(vpa)) {
      throw new ServiceError(
        "Please provide a valid UPI ID (e.g. business@okicici).",
        "INVALID_UPI_VPA",
        400,
        { field: "upiVpa" }
      );
    }
    business.upiVpa = vpa || undefined;
  }

  await business.save();
  await emitBusinessEvent({
    businessId,
    type: "LEDGER_UPDATED",
    payload: { entityType: "Business" },
  });
  return formatBusiness(business);
}

/**
 * Explicitly converts a MAJOR_LEGACY business record to PAISE minor units.
 */
async function convertCurrentBusinessToPaise({ businessId }) {
  assertValidBusinessId(businessId);
  const business = await BusinessModel.findById(businessId);
  if (!business) {
    throw new ServiceError("Business not found.", "BUSINESS_NOT_FOUND", 404);
  }
  const alreadyPaise = business.monetaryUnit === "PAISE";
  convertLegacyBusinessToPaise(business);
  if (!alreadyPaise) {
    await business.save();
    await emitBusinessEvent({
      businessId,
      type: "LEDGER_UPDATED",
      payload: { entityType: "Business", convertedToPaise: true },
    });
  }
  return {
    converted: !alreadyPaise,
    business: formatBusiness(business),
  };
}

module.exports = {
  formatBusiness,
  listUserBusinesses,
  createBusinessForUser,
  updateCurrentBusiness,
  convertCurrentBusinessToPaise,
};
