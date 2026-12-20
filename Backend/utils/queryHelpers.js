const { isValidDate } = require("./monetary");
const { ServiceError } = require("./ServiceError");

/**
 * Escapes special regular-expression characters in user search queries to prevent ReDoS.
 */
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parses a strictly positive integer query parameter within optional bounds.
 */
function parseStrictPositiveInt(rawVal, defaultValue, paramName, maxValue = null) {
  if (rawVal === undefined || rawVal === "") {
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
 * Parses and validates a date input (Date, ISO string, or timestamp).
 */
function parseDateInput(val, fieldName, errorCode = "INVALID_DATE") {
  if (val instanceof Date) {
    if (!isValidDate(val)) {
      throw new ServiceError(`Valid ${fieldName} is required.`, errorCode, 400, {
        field: fieldName,
      });
    }
    return val;
  }
  if (typeof val === "string" || typeof val === "number") {
    const parsed = new Date(val);
    if (isValidDate(parsed)) {
      return parsed;
    }
  }
  throw new ServiceError(`Valid ${fieldName} is required.`, errorCode, 400, {
    field: fieldName,
  });
}

/**
 * Validates that a request body is a plain JSON object containing only allowed keys
 * and rejecting immutable or unexpected properties.
 */
function assertAllowedBodyKeys(
  body,
  allowedKeys,
  immutableKeys = new Set(["_id", "id", "businessId", "createdAt", "updatedAt", "__v"]),
  { requireNonEmpty = false } = {}
) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ServiceError(
      "Request body must be a valid JSON object.",
      "INVALID_PAYLOAD",
      400
    );
  }

  const keys = Object.keys(body);
  if (requireNonEmpty && keys.length === 0) {
    throw new ServiceError(
      "At least one writable field must be provided for update.",
      "EMPTY_UPDATE_PAYLOAD",
      400
    );
  }

  for (const key of keys) {
    if (immutableKeys.has(key)) {
      throw new ServiceError(
        `Field '${key}' is immutable and cannot be set or modified.`,
        "IMMUTABLE_FIELD_FORBIDDEN",
        400,
        { field: key }
      );
    }
    if (!allowedKeys.has(key)) {
      throw new ServiceError(
        `Unexpected field '${key}' is not allowed.`,
        "UNEXPECTED_FIELD",
        400,
        { field: key }
      );
    }
  }
}

/**
 * Builds consistent pagination metadata from page, limit, and totalItems.
 */
function buildPaginationMeta({ page, limit, totalItems }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

/**
 * Parses sortBy and sortOrder query parameters against an allowed field whitelist.
 */
function parseSortParams(query, allowedFields, defaultSort) {
  const hasSortBy =
    query.sortBy !== undefined && String(query.sortBy).trim() !== "";
  const hasSortOrder =
    query.sortOrder !== undefined && String(query.sortOrder).trim() !== "";

  let sortDir = -1;
  if (hasSortOrder) {
    const normalized = String(query.sortOrder).trim().toLowerCase();
    if (normalized === "asc") {
      sortDir = 1;
    } else if (normalized === "desc") {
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
    const sortField = String(query.sortBy).trim();
    if (!allowedFields.has(sortField)) {
      throw new ServiceError(
        `Invalid sortBy field '${sortField}'. Allowed fields: ${Array.from(
          allowedFields
        ).join(", ")}.`,
        "INVALID_SORT",
        400,
        { field: "sortBy" }
      );
    }
    return { [sortField]: sortDir, _id: -1 };
  }

  if (hasSortOrder) {
    const firstKey = Object.keys(defaultSort)[0] || "createdAt";
    return { [firstKey]: sortDir, _id: -1 };
  }

  return defaultSort;
}

module.exports = {
  escapeRegex,
  parseStrictPositiveInt,
  parseDateInput,
  assertAllowedBodyKeys,
  buildPaginationMeta,
  parseSortParams,
};
