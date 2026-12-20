const mongoose = require("mongoose");
const {
  BusinessMembershipModel,
} = require("../model/BusinessMembershipModel");
const { isValidObjectId } = require("../utils/monetary");

/**
 * Middleware to verify that the authenticated user possesses an authorized
 * membership for the requested business context.
 *
 * Resolves business from:
 * 1. Header: 'x-business-id'
 * 2. URL param: :businessId
 * 3. Query string: ?businessId=...
 * 4. User default: req.user.defaultBusinessId
 *
 * Attaches req.business, req.businessId, req.membership, and req.role.
 */
const businessContextMiddleware = async (req, res, next) => {
  if (!req.user || !req.user.id) {
    return res.status(401).json({
      error: {
        message: "Authentication required prior to business context resolution.",
        code: "AUTH_REQUIRED",
      },
    });
  }

  const requestedBusinessId =
    req.headers["x-business-id"] ||
    req.params.businessId ||
    req.query.businessId ||
    req.user.defaultBusinessId;

  if (!requestedBusinessId) {
    return res.status(400).json({
      error: {
        message:
          "Business context required. Please provide a valid 'x-business-id' header or query parameter.",
        code: "BUSINESS_ID_MISSING",
      },
    });
  }

  if (!isValidObjectId(requestedBusinessId)) {
    return res.status(400).json({
      error: {
        message: "Malformed business identifier provided.",
        code: "INVALID_BUSINESS_ID",
      },
    });
  }

  try {
    const membership = await BusinessMembershipModel.findOne({
      userId: req.user.id,
      businessId: requestedBusinessId,
    }).populate("businessId");

    if (!membership || !membership.businessId) {
      return res.status(403).json({
        error: {
          message:
            "Access denied. You do not hold an authorized membership in this business organization.",
          code: "FORBIDDEN_BUSINESS_ACCESS",
        },
      });
    }

    req.business = membership.businessId;
    req.businessId = membership.businessId._id;
    req.membership = membership;
    req.role = membership.role;

    next();
  } catch (err) {
    console.error("Error resolving business context:", err.message);
    return res.status(500).json({
      error: {
        message: "Failed to resolve business authorization context.",
        code: "BUSINESS_CONTEXT_ERROR",
      },
    });
  }
};

module.exports = businessContextMiddleware;
