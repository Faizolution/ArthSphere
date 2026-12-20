const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const {
  listCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
} = require("../services/partyDirectoryService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];

// Apply authentication and verified business-context resolution to all customer routes
router.use(authMiddleware, businessContextMiddleware);

/**
 * GET /api/customers
 * Lists customers for the authenticated business with pagination, search, and status filter.
 */
router.get("/", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await listCustomers({
      businessId: req.businessId,
      query: req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/customers/:id
 * Retrieves a single customer belonging to the authenticated business.
 */
router.get("/:id", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const customer = await getCustomerById({
      businessId: req.businessId,
      customerId: req.params.id,
    });
    return res.status(200).json({ customer });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/customers
 * Creates a new customer scoped to the authenticated business.
 */
router.post("/", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const customer = await createCustomer({
      businessId: req.businessId,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "CUSTOMER_CREATED",
      entityType: "Customer",
      entityId: customer._id,
      metadata: { name: customer.name, gstin: customer.gstin },
      req,
    });
    return res.status(201).json({
      message: "Customer created successfully.",
      customer,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/customers/:id
 * Updates allowed fields of an existing customer scoped to the authenticated business.
 */
router.patch("/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const customer = await updateCustomer({
      businessId: req.businessId,
      customerId: req.params.id,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "CUSTOMER_UPDATED",
      entityType: "Customer",
      entityId: customer._id,
      metadata: { updatedFields: Object.keys(req.body || {}) },
      req,
    });
    return res.status(200).json({
      message: "Customer updated successfully.",
      customer,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/customers/:id
 * Deletes a customer if and only if they are not referenced by any invoices.
 */
router.delete("/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const result = await deleteCustomer({
      businessId: req.businessId,
      customerId: req.params.id,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "CUSTOMER_DELETED",
      entityType: "Customer",
      entityId: req.params.id,
      req,
    });
    return res.status(200).json({
      message: "Customer deleted successfully.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
