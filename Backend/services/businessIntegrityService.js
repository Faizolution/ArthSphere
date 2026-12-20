const {
  BusinessMembershipModel,
} = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const { isValidObjectId } = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");

/**
 * Validates that a businessId is present and a valid MongoDB ObjectId.
 */
function assertValidBusinessId(businessId) {
  if (!isValidObjectId(businessId)) {
    throw new ServiceError(
      "A valid authorized businessId is required.",
      "INVALID_BUSINESS_CONTEXT",
      400
    );
  }
}

/**
 * Verifies that an authenticated user holds an active membership (and optional required role)
 * in the target business. Never trusts a client-supplied businessId without membership verification.
 *
 * @param {Object} params
 * @param {string|ObjectId} params.userId
 * @param {string|ObjectId} params.businessId
 * @param {Array<string>} [params.allowedRoles] - Optional role whitelist (e.g., ["OWNER", "ADMIN", "MEMBER"])
 * @param {Object} [params.session] - Optional Mongoose ClientSession
 */
async function verifyBusinessAccess({
  userId,
  businessId,
  allowedRoles = null,
  session = null,
}) {
  if (!isValidObjectId(userId)) {
    throw new ServiceError(
      "Authenticated userId is required.",
      "AUTH_REQUIRED",
      401
    );
  }
  assertValidBusinessId(businessId);

  const query = BusinessMembershipModel.findOne({
    userId,
    businessId,
  });
  if (session) query.session(session);

  const membership = await query;
  if (!membership) {
    throw new ServiceError(
      "Access denied. User does not hold an authorized membership in the target business.",
      "FORBIDDEN_BUSINESS_ACCESS",
      403
    );
  }

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(membership.role)
  ) {
    throw new ServiceError(
      `Insufficient role permissions. Required one of: ${allowedRoles.join(", ")}.`,
      "INSUFFICIENT_ROLE_PERMISSIONS",
      403
    );
  }

  return membership;
}

/**
 * Internal helper to verify that a referenced document belongs to `businessId`.
 * Rejects cross-business references with 403 CROSS_BUSINESS_REFERENCE_FORBIDDEN.
 */
async function verifyScopedEntity({
  Model,
  entityName,
  entityId,
  businessId,
  session = null,
}) {
  assertValidBusinessId(businessId);

  if (!isValidObjectId(entityId)) {
    throw new ServiceError(
      `Valid ${entityName} ID is required.`,
      `INVALID_${entityName.toUpperCase()}_ID`,
      400
    );
  }

  const scopedQuery = Model.findOne({ _id: entityId, businessId });
  if (session) scopedQuery.session(session);
  const ownedDoc = await scopedQuery;

  if (ownedDoc) {
    return ownedDoc;
  }

  // Determine whether the document belongs to a different business (cross-tenant reference attack)
  const unscopedQuery = Model.findById(entityId).select("_id businessId");
  if (session) unscopedQuery.session(session);
  const foreignDoc = await unscopedQuery;

  if (foreignDoc) {
    throw new ServiceError(
      `Cross-business reference rejected: ${entityName} belongs to another business organization.`,
      "CROSS_BUSINESS_REFERENCE_FORBIDDEN",
      403,
      { entityName, entityId: String(entityId) }
    );
  }

  throw new ServiceError(
    `${entityName} not found in the authorized business.`,
    `${entityName.toUpperCase()}_NOT_FOUND`,
    404
  );
}

/**
 * Ensures an invoice's referenced customer belongs to the exact same business.
 * When `requireActive: true`, rejects inactive customers with 400 CUSTOMER_INACTIVE.
 */
async function verifyCustomerOwnership({
  businessId,
  customerId,
  session = null,
  requireActive = false,
}) {
  const customer = await verifyScopedEntity({
    Model: CustomerModel,
    entityName: "Customer",
    entityId: customerId,
    businessId,
    session,
  });

  if (requireActive && customer.isActive === false) {
    throw new ServiceError(
      `Customer '${customer.name}' is inactive and cannot be used for new invoices. Reactivate the customer first.`,
      "CUSTOMER_INACTIVE",
      400,
      { customerId: String(customer._id) }
    );
  }

  return customer;
}

/**
 * Ensures a supplier bill's referenced supplier belongs to the exact same business.
 * When `requireActive: true`, rejects inactive suppliers with 400 SUPPLIER_INACTIVE.
 */
async function verifySupplierOwnership({
  businessId,
  supplierId,
  session = null,
  requireActive = false,
}) {
  const supplier = await verifyScopedEntity({
    Model: SupplierModel,
    entityName: "Supplier",
    entityId: supplierId,
    businessId,
    session,
  });

  if (requireActive && supplier.isActive === false) {
    throw new ServiceError(
      `Supplier '${supplier.name}' is inactive and cannot be used for new supplier bills. Reactivate the supplier first.`,
      "SUPPLIER_INACTIVE",
      400,
      { supplierId: String(supplier._id) }
    );
  }

  return supplier;
}

/**
 * Ensures a payment receipt's referenced invoice belongs to the exact same business.
 */
async function verifyInvoiceOwnership({
  businessId,
  invoiceId,
  session = null,
}) {
  return verifyScopedEntity({
    Model: InvoiceModel,
    entityName: "Invoice",
    entityId: invoiceId,
    businessId,
    session,
  });
}

/**
 * Ensures a supplier bill payment's referenced supplier bill belongs to the exact same business.
 */
async function verifySupplierBillOwnership({
  businessId,
  supplierBillId,
  session = null,
}) {
  return verifyScopedEntity({
    Model: SupplierBillModel,
    entityName: "SupplierBill",
    entityId: supplierBillId,
    businessId,
    session,
  });
}

module.exports = {
  assertValidBusinessId,
  verifyBusinessAccess,
  verifyCustomerOwnership,
  verifySupplierOwnership,
  verifyInvoiceOwnership,
  verifySupplierBillOwnership,
};
