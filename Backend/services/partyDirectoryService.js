const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const { isValidObjectId } = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");
const { withDocumentLock } = require("../utils/transactionManager");
const { assertValidBusinessId } = require("./businessIntegrityService");

/**
 * Strict allowlist of writable fields for Customer and Supplier create/update operations.
 * Any attempt to pass `_id`, `businessId`, `createdAt`, `updatedAt`, or unknown properties
 * is rejected explicitly.
 */
const WRITABLE_PARTY_FIELDS = new Set([
  "name",
  "contactPerson",
  "email",
  "phone",
  "gstin",
  "address",
  "city",
  "state",
  "postalCode",
  "notes",
  "isActive",
]);

const IMMUTABLE_FIELDS = new Set([
  "_id",
  "id",
  "businessId",
  "createdAt",
  "updatedAt",
  "__v",
]);

const ALLOWED_SORT_FIELDS = new Set([
  "name",
  "createdAt",
  "updatedAt",
  "city",
  "state",
  "isActive",
]);

/**
 * Escapes special regular-expression characters in user search queries to prevent ReDoS.
 */
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Validates and extracts writable fields from an incoming request body.
 * Rejects immutable or unexpected fields and validates field types.
 */
function sanitizeAndValidatePartyPayload(body, { isUpdate = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ServiceError(
      "Request body must be a valid JSON object.",
      "INVALID_PAYLOAD",
      400
    );
  }

  const keys = Object.keys(body);
  if (isUpdate && keys.length === 0) {
    throw new ServiceError(
      "At least one writable field must be provided for update.",
      "EMPTY_UPDATE_PAYLOAD",
      400
    );
  }

  const sanitized = {};

  for (const key of keys) {
    if (IMMUTABLE_FIELDS.has(key)) {
      throw new ServiceError(
        `Field '${key}' is immutable and cannot be set or modified.`,
        "IMMUTABLE_FIELD_FORBIDDEN",
        400,
        { field: key }
      );
    }

    if (!WRITABLE_PARTY_FIELDS.has(key)) {
      throw new ServiceError(
        `Unexpected field '${key}' is not allowed.`,
        "UNEXPECTED_FIELD_REJECTED",
        400,
        { field: key }
      );
    }

    const val = body[key];

    if (key === "isActive") {
      if (typeof val !== "boolean") {
        throw new ServiceError(
          "Field 'isActive' must be a boolean (true or false).",
          "VALIDATION_FAILED",
          400,
          { field: "isActive" }
        );
      }
      sanitized.isActive = val;
      continue;
    }

    if (val !== undefined && val !== null && typeof val !== "string") {
      throw new ServiceError(
        `Field '${key}' must be a string.`,
        "VALIDATION_FAILED",
        400,
        { field: key }
      );
    }

    sanitized[key] = val === null ? undefined : val;
  }

  if (!isUpdate || Object.prototype.hasOwnProperty.call(sanitized, "name")) {
    if (
      typeof sanitized.name !== "string" ||
      sanitized.name.trim().length === 0
    ) {
      throw new ServiceError(
        "Name is required and cannot be empty.",
        "VALIDATION_FAILED",
        400,
        { field: "name" }
      );
    }
  }

  return sanitized;
}

/**
 * Verifies at the service layer that no other record in the same business holds the same normalized GSTIN.
 * Provides deterministic conflict detection even if background index builds are pending or skipped on legacy data.
 */
async function assertUniqueBusinessGstin({
  Model,
  entityLabel,
  businessId,
  gstin,
  excludeId = null,
}) {
  if (!gstin || typeof gstin !== "string" || gstin.trim().length === 0) {
    return;
  }

  const normalizedGstin = gstin.trim().toUpperCase();
  const conflictQuery = {
    businessId,
    gstin: normalizedGstin,
  };
  if (excludeId) {
    conflictQuery._id = { $ne: excludeId };
  }

  const existing = await Model.findOne(conflictQuery).select("_id");
  if (existing) {
    throw new ServiceError(
      `A ${entityLabel.toLowerCase()} with the same GSTIN already exists in your business.`,
      "DUPLICATE_RECORD",
      409,
      { field: "gstin" }
    );
  }
}

/**
 * Translates Mongoose ValidationError or MongoDB E11000 duplicate-key errors into ServiceError.
 */
function handlePersistenceError(err, entityLabel) {
  if (err instanceof ServiceError) {
    throw err;
  }

  if (err && err.name === "ValidationError" && err.errors) {
    const firstKey = Object.keys(err.errors)[0];
    const firstMsg =
      err.errors[firstKey]?.message || `Invalid ${entityLabel} data.`;
    const fieldErrors = {};
    for (const [k, v] of Object.entries(err.errors)) {
      fieldErrors[k] = v.message;
    }
    throw new ServiceError(firstMsg, "VALIDATION_FAILED", 400, {
      field: firstKey,
      fieldErrors,
    });
  }

  if (err && err.code === 11000) {
    const dupField =
      (err.keyPattern && Object.keys(err.keyPattern).find((k) => k !== "businessId")) ||
      "gstin";
    throw new ServiceError(
      `A ${entityLabel.toLowerCase()} with the same ${dupField.toUpperCase()} already exists in your business.`,
      "DUPLICATE_RECORD",
      409,
      { field: dupField }
    );
  }

  throw err;
}

/**
 * Strictly parses a pagination integer query parameter.
 */
function parseStrictPositiveInt(rawVal, defaultValue, paramName, maxValue = null) {
  if (rawVal === undefined) {
    return defaultValue;
  }
  if (
    typeof rawVal === "boolean" ||
    rawVal === null ||
    Array.isArray(rawVal) ||
    (typeof rawVal === "string" && !/^\d+$/.test(rawVal.trim()))
  ) {
    throw new ServiceError(
      maxValue
        ? `Query parameter '${paramName}' must be an integer between 1 and ${maxValue}.`
        : `Query parameter '${paramName}' must be a positive integer.`,
      "INVALID_PAGINATION",
      400,
      { field: paramName }
    );
  }

  const parsed = Number(rawVal);
  if (!Number.isInteger(parsed) || parsed < 1 || (maxValue && parsed > maxValue)) {
    throw new ServiceError(
      maxValue
        ? `Query parameter '${paramName}' must be an integer between 1 and ${maxValue}.`
        : `Query parameter '${paramName}' must be a positive integer.`,
      "INVALID_PAGINATION",
      400,
      { field: paramName }
    );
  }
  return parsed;
}

/**
 * Parses and validates pagination, filter, and sort query parameters.
 */
function buildListFilterAndPagination(businessId, queryParams = {}) {
  assertValidBusinessId(businessId);

  const rawPage = parseStrictPositiveInt(queryParams.page, 1, "page");
  const rawLimit = parseStrictPositiveInt(queryParams.limit, 10, "limit", 100);

  const filter = { businessId };

  // Status filter: isActive or status ("active" | "inactive" | "true" | "false" | "all")
  const statusParam =
    queryParams.isActive !== undefined
      ? String(queryParams.isActive).trim().toLowerCase()
      : queryParams.status !== undefined
      ? String(queryParams.status).trim().toLowerCase()
      : "all";

  if (statusParam === "true" || statusParam === "active") {
    filter.isActive = true;
  } else if (statusParam === "false" || statusParam === "inactive") {
    filter.isActive = false;
  } else if (statusParam !== "all" && statusParam !== "") {
    throw new ServiceError(
      "Invalid status filter. Use 'true', 'false', 'active', 'inactive', or 'all'.",
      "INVALID_STATUS_FILTER",
      400
    );
  }

  // Sort allowlist validation
  let sort = { isActive: -1, name: 1, createdAt: -1 };
  const hasSortBy =
    queryParams.sortBy !== undefined && String(queryParams.sortBy).trim() !== "";
  const hasSortOrder =
    queryParams.sortOrder !== undefined &&
    String(queryParams.sortOrder).trim() !== "";

  let sortDir = 1;
  if (hasSortOrder) {
    const normalizedOrder = String(queryParams.sortOrder).trim().toLowerCase();
    if (normalizedOrder === "asc") {
      sortDir = 1;
    } else if (normalizedOrder === "desc") {
      sortDir = -1;
    } else {
      throw new ServiceError(
        "Invalid sortOrder parameter. Allowed values are 'asc' or 'desc'.",
        "INVALID_SORT",
        400,
        { field: "sortOrder" }
      );
    }
  }

  if (hasSortBy) {
    const sortField = String(queryParams.sortBy).trim();
    if (!ALLOWED_SORT_FIELDS.has(sortField)) {
      throw new ServiceError(
        `Invalid sortBy field '${sortField}'. Allowed fields: ${Array.from(
          ALLOWED_SORT_FIELDS
        ).join(", ")}.`,
        "INVALID_SORT",
        400,
        { field: "sortBy" }
      );
    }
    sort = { [sortField]: sortDir, _id: 1 };
  } else if (hasSortOrder) {
    sort = { isActive: -1, name: sortDir, createdAt: -1 };
  }

  // Search filter across name, contactPerson, email, phone, gstin, city, state
  if (
    typeof queryParams.search === "string" &&
    queryParams.search.trim().length > 0
  ) {
    const trimmedSearch = queryParams.search.trim();
    if (trimmedSearch.length > 100) {
      throw new ServiceError(
        "Search query cannot exceed 100 characters.",
        "INVALID_SEARCH_QUERY",
        400
      );
    }
    const safePattern = new RegExp(escapeRegex(trimmedSearch), "i");
    filter.$or = [
      { name: safePattern },
      { contactPerson: safePattern },
      { email: safePattern },
      { phone: safePattern },
      { gstin: safePattern },
      { city: safePattern },
      { state: safePattern },
    ];
  }

  return {
    filter,
    sort,
    page: rawPage,
    limit: rawLimit,
    skip: (rawPage - 1) * rawLimit,
  };
}

// ==========================================
// Customer Operations
// ==========================================

async function listCustomers({ businessId, query = {} }) {
  const { filter, sort, page, limit, skip } = buildListFilterAndPagination(
    businessId,
    query
  );

  const [customers, totalItems] = await Promise.all([
    CustomerModel.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    CustomerModel.countDocuments(filter),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return {
    customers,
    items: customers,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

async function getCustomerById({ businessId, customerId }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(customerId)) {
    throw new ServiceError(
      "Malformed customer ID provided.",
      "INVALID_CUSTOMER_ID",
      400
    );
  }

  const customer = await CustomerModel.findOne({
    _id: customerId,
    businessId,
  });

  if (!customer) {
    throw new ServiceError(
      "Customer record not found in your business.",
      "CUSTOMER_NOT_FOUND",
      404
    );
  }

  return customer;
}

async function createCustomer({ businessId, body }) {
  assertValidBusinessId(businessId);
  const sanitized = sanitizeAndValidatePartyPayload(body, { isUpdate: false });

  try {
    const customer = new CustomerModel({
      ...sanitized,
      businessId,
    });
    await customer.validate();

    const persistCustomer = async () => {
      await assertUniqueBusinessGstin({
        Model: CustomerModel,
        entityLabel: "Customer",
        businessId,
        gstin: customer.gstin,
      });
      await customer.save();
      return customer;
    };

    if (customer.gstin) {
      return await withDocumentLock(
        `gstin:Customer:${String(businessId)}:${customer.gstin}`,
        persistCustomer
      );
    }
    return await persistCustomer();
  } catch (err) {
    handlePersistenceError(err, "Customer");
  }
}

async function updateCustomer({ businessId, customerId, body }) {
  const customer = await getCustomerById({ businessId, customerId });
  const sanitized = sanitizeAndValidatePartyPayload(body, { isUpdate: true });

  for (const [key, val] of Object.entries(sanitized)) {
    customer[key] = val;
  }

  try {
    await customer.validate();

    const persistCustomerUpdate = async () => {
      await assertUniqueBusinessGstin({
        Model: CustomerModel,
        entityLabel: "Customer",
        businessId,
        gstin: customer.gstin,
        excludeId: customer._id,
      });
      await customer.save();
      return customer;
    };

    if (customer.gstin) {
      return await withDocumentLock(
        `gstin:Customer:${String(businessId)}:${customer.gstin}`,
        persistCustomerUpdate
      );
    }
    return await persistCustomerUpdate();
  } catch (err) {
    handlePersistenceError(err, "Customer");
  }
}

async function deleteCustomer({ businessId, customerId }) {
  const customer = await getCustomerById({ businessId, customerId });

  const linkedInvoices = await InvoiceModel.find({
    businessId,
    customerId: customer._id,
  }).select("_id");

  const invoiceCount = linkedInvoices.length;
  if (invoiceCount > 0) {
    const invoiceIds = linkedInvoices.map((inv) => inv._id);
    const receiptCount = await PaymentReceiptModel.countDocuments({
      businessId,
      invoiceId: { $in: invoiceIds },
    });

    throw new ServiceError(
      `Cannot delete customer '${customer.name}' because they are referenced by ${invoiceCount} invoice(s)${
        receiptCount > 0 ? ` and ${receiptCount} payment receipt(s)` : ""
      }. Deactivate the customer instead to preserve financial history.`,
      "CUSTOMER_REFERENCED_BY_INVOICES",
      409,
      { invoiceCount, receiptCount }
    );
  }

  await CustomerModel.deleteOne({ _id: customer._id, businessId });
  return { deletedId: customer._id, name: customer.name };
}

// ==========================================
// Supplier Operations
// ==========================================

async function listSuppliers({ businessId, query = {} }) {
  const { filter, sort, page, limit, skip } = buildListFilterAndPagination(
    businessId,
    query
  );

  const [suppliers, totalItems] = await Promise.all([
    SupplierModel.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit),
    SupplierModel.countDocuments(filter),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return {
    suppliers,
    items: suppliers,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

async function getSupplierById({ businessId, supplierId }) {
  assertValidBusinessId(businessId);
  if (!isValidObjectId(supplierId)) {
    throw new ServiceError(
      "Malformed supplier ID provided.",
      "INVALID_SUPPLIER_ID",
      400
    );
  }

  const supplier = await SupplierModel.findOne({
    _id: supplierId,
    businessId,
  });

  if (!supplier) {
    throw new ServiceError(
      "Supplier record not found in your business.",
      "SUPPLIER_NOT_FOUND",
      404
    );
  }

  return supplier;
}

async function createSupplier({ businessId, body }) {
  assertValidBusinessId(businessId);
  const sanitized = sanitizeAndValidatePartyPayload(body, { isUpdate: false });

  try {
    const supplier = new SupplierModel({
      ...sanitized,
      businessId,
    });
    await supplier.validate();

    const persistSupplier = async () => {
      await assertUniqueBusinessGstin({
        Model: SupplierModel,
        entityLabel: "Supplier",
        businessId,
        gstin: supplier.gstin,
      });
      await supplier.save();
      return supplier;
    };

    if (supplier.gstin) {
      return await withDocumentLock(
        `gstin:Supplier:${String(businessId)}:${supplier.gstin}`,
        persistSupplier
      );
    }
    return await persistSupplier();
  } catch (err) {
    handlePersistenceError(err, "Supplier");
  }
}

async function updateSupplier({ businessId, supplierId, body }) {
  const supplier = await getSupplierById({ businessId, supplierId });
  const sanitized = sanitizeAndValidatePartyPayload(body, { isUpdate: true });

  for (const [key, val] of Object.entries(sanitized)) {
    supplier[key] = val;
  }

  try {
    await supplier.validate();

    const persistSupplierUpdate = async () => {
      await assertUniqueBusinessGstin({
        Model: SupplierModel,
        entityLabel: "Supplier",
        businessId,
        gstin: supplier.gstin,
        excludeId: supplier._id,
      });
      await supplier.save();
      return supplier;
    };

    if (supplier.gstin) {
      return await withDocumentLock(
        `gstin:Supplier:${String(businessId)}:${supplier.gstin}`,
        persistSupplierUpdate
      );
    }
    return await persistSupplierUpdate();
  } catch (err) {
    handlePersistenceError(err, "Supplier");
  }
}

async function deleteSupplier({ businessId, supplierId }) {
  const supplier = await getSupplierById({ businessId, supplierId });

  const linkedBills = await SupplierBillModel.find({
    businessId,
    supplierId: supplier._id,
  }).select("_id");

  const billCount = linkedBills.length;
  if (billCount > 0) {
    const billIds = linkedBills.map((b) => b._id);
    const paymentCount = await SupplierBillPaymentModel.countDocuments({
      businessId,
      supplierBillId: { $in: billIds },
    });

    throw new ServiceError(
      `Cannot delete supplier '${supplier.name}' because they are referenced by ${billCount} supplier bill(s)${
        paymentCount > 0 ? ` and ${paymentCount} bill payment(s)` : ""
      }. Deactivate the supplier instead to preserve financial history.`,
      "SUPPLIER_REFERENCED_BY_BILLS",
      409,
      { billCount, paymentCount }
    );
  }

  await SupplierModel.deleteOne({ _id: supplier._id, businessId });
  return { deletedId: supplier._id, name: supplier.name };
}

module.exports = {
  WRITABLE_PARTY_FIELDS,
  IMMUTABLE_PARTY_FIELDS: IMMUTABLE_FIELDS,
  ALLOWED_SORT_FIELDS,
  sanitizeAndValidatePartyPayload,
  listCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  listSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  deleteSupplier,
};
