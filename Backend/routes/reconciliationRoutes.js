const express = require("express");
const multer = require("multer");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { recordAuditEvent } = require("../services/auditService");
const { emitBusinessEvent } = require("../services/eventBusService");
const {
  previewBankReconciliation,
  commitBankReconciliation,
} = require("../services/reconciliationService");
const { ServiceError } = require("../utils/ServiceError");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const isCsv =
      file.mimetype === "text/csv" ||
      file.mimetype === "application/vnd.ms-excel" ||
      String(file.originalname || "").toLowerCase().endsWith(".csv");
    if (!isCsv) {
      return cb(new ServiceError("Only .csv bank statement files are supported.", "INVALID_FILE_TYPE", 400));
    }
    return cb(null, true);
  },
});

router.use(authMiddleware, businessContextMiddleware);

router.post(
  "/preview",
  roleMiddleware(["OWNER", "ADMIN", "MEMBER"]),
  upload.single("file"),
  async (req, res, next) => {
    try {
      const csvText = req.file
        ? req.file.buffer.toString("utf8")
        : req.body?.csvText;
      const rows = req.body?.rows;

      if (!csvText && !Array.isArray(rows)) {
        throw new ServiceError(
          "Provide either a CSV file upload or csvText/rows in the request body.",
          "MISSING_STATEMENT_INPUT",
          400
        );
      }

      const result = await previewBankReconciliation({
        businessId: req.businessId,
        csvText,
        rows,
      });
      await emitBusinessEvent({
        businessId: req.businessId,
        type: "RECONCILIATION_COMMITTED",
        payload: {
          batchId: result.batchId,
          committedCount: result.committedCount,
        },
      });

      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/commit",
  roleMiddleware(["OWNER", "ADMIN", "MEMBER"]),
  async (req, res, next) => {
    try {
      const result = await commitBankReconciliation({
        businessId: req.businessId,
        batchId: req.body?.batchId,
        matches: req.body?.matches,
        invoiceTxOptions: req.app.locals.invoiceTransactionOptions || {},
        billTxOptions: req.app.locals.supplierBillTransactionOptions || {},
      });

      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "BANK_RECONCILIATION_COMMITTED",
        entityType: "BankReconciliation",
        entityId: result.batchId,
        metadata: {
          committedCount: result.committedCount,
          replayedCount: result.replayedCount,
        },
        req,
      });

      await emitBusinessEvent({
        businessId: req.businessId,
        type: "RECONCILIATION_COMMITTED",
        payload: {
          batchId: result.batchId,
          committedCount: result.committedCount,
        },
      });

      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
