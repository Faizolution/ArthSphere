const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const {
  listSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  deleteSupplier,
} = require("../services/partyDirectoryService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "MEMBER"];

// Apply authentication and verified business-context resolution to all supplier routes
router.use(authMiddleware, businessContextMiddleware);

/**
 * GET /api/suppliers
 * Lists suppliers for the authenticated business with pagination, search, and status filter.
 */
router.get("/", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const result = await listSuppliers({
      businessId: req.businessId,
      query: req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/suppliers/:id
 * Retrieves a single supplier belonging to the authenticated business.
 */
router.get("/:id", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const supplier = await getSupplierById({
      businessId: req.businessId,
      supplierId: req.params.id,
    });
    return res.status(200).json({ supplier });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/suppliers
 * Creates a new supplier scoped to the authenticated business.
 */
router.post("/", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const supplier = await createSupplier({
      businessId: req.businessId,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "SUPPLIER_CREATED",
      entityType: "Supplier",
      entityId: supplier._id,
      metadata: { name: supplier.name, gstin: supplier.gstin },
      req,
    });
    return res.status(201).json({
      message: "Supplier created successfully.",
      supplier,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/suppliers/:id
 * Updates allowed fields of an existing supplier scoped to the authenticated business.
 */
router.patch("/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const supplier = await updateSupplier({
      businessId: req.businessId,
      supplierId: req.params.id,
      body: req.body,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "SUPPLIER_UPDATED",
      entityType: "Supplier",
      entityId: supplier._id,
      metadata: { updatedFields: Object.keys(req.body || {}) },
      req,
    });
    return res.status(200).json({
      message: "Supplier updated successfully.",
      supplier,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/suppliers/:id
 * Deletes a supplier if and only if they are not referenced by any supplier bills.
 */
router.delete("/:id", roleMiddleware(WRITE_ROLES), async (req, res, next) => {
  try {
    const result = await deleteSupplier({
      businessId: req.businessId,
      supplierId: req.params.id,
    });
    await recordAuditEvent({
      businessId: req.businessId,
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      action: "SUPPLIER_DELETED",
      entityType: "Supplier",
      entityId: req.params.id,
      req,
    });
    return res.status(200).json({
      message: "Supplier deleted successfully.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
