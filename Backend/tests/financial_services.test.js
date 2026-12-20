const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { BusinessModel } = require("../model/BusinessModel");
const {
  BusinessMembershipModel,
} = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { SupplierBillModel } = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");

const {
  verifyBusinessAccess,
  verifyCustomerOwnership,
  verifySupplierOwnership,
  verifyInvoiceOwnership,
  verifySupplierBillOwnership,
} = require("../services/businessIntegrityService");

const {
  createInvoice,
  issueInvoice,
  cancelInvoice,
  getInvoicePaymentSummary,
  recordInvoicePayment,
} = require("../services/invoiceService");

const {
  createSupplierBill,
  receiveSupplierBill,
  cancelSupplierBill,
  getSupplierBillPaymentSummary,
  recordSupplierBillPayment,
} = require("../services/supplierBillService");

const {
  resolveBusinessMonetaryAmounts,
  convertLegacyBusinessToPaise,
} = require("../utils/monetary");

/**
 * Dedicated, ephemeral local test database URI.
 * Never reads or connects to process.env.MONGO_URL.
 */
const ISOLATED_DB_NAME = `arthsphere_phase2b_test_${Date.now()}_${Math.floor(
  Math.random() * 10000
)}`;
const ISOLATED_TEST_URI = `mongodb://127.0.0.1:27017/${ISOLATED_DB_NAME}`;

/**
 * Creates a controlled unit-of-work transaction session adapter for testing
 * transactional commit/abort/rollback semantics on a standalone local MongoDB daemon
 * (which does not support native replica-set session.startTransaction()).
 */
function createTestSessionAdapter() {
  const state = {
    started: false,
    committed: false,
    aborted: false,
  };
  return {
    state,
    session: null,
    async startTransaction() {
      state.started = true;
    },
    async commitTransaction() {
      state.committed = true;
    },
    async abortTransaction() {
      state.aborted = true;
    },
  };
}

describe("Phase 2B: Financial Services, Cross-Business Integrity & Concurrency Suite", () => {
  let bizA;
  let bizB;
  let ownerUserAId;
  let viewerUserAId;
  let outsiderUserId;
  let customerA;
  let customerB;
  let supplierA;
  let supplierB;

  before(async () => {
    await mongoose.connect(ISOLATED_TEST_URI, {
      serverSelectionTimeoutMS: 4000,
    });

    ownerUserAId = new mongoose.Types.ObjectId();
    viewerUserAId = new mongoose.Types.ObjectId();
    outsiderUserId = new mongoose.Types.ObjectId();

    bizA = await BusinessModel.create({
      name: "Alpha Wholesale Enterprises",
      currency: "INR",
      monetaryUnit: "PAISE",
      openingCashBalance: 10000000, // ₹1,00,000.00 in paise
      safetyThreshold: 5000000, // ₹50,000.00 in paise
    });

    bizB = await BusinessModel.create({
      name: "Beta Industrial Supplies",
      currency: "INR",
      monetaryUnit: "PAISE",
      openingCashBalance: 5000000,
      safetyThreshold: 2500000,
    });

    await BusinessMembershipModel.create([
      { userId: ownerUserAId, businessId: bizA._id, role: "OWNER" },
      { userId: viewerUserAId, businessId: bizA._id, role: "VIEWER" },
    ]);

    customerA = await CustomerModel.create({
      businessId: bizA._id,
      name: "Shree Ganesh Retailers",
      email: "billing@ganeshretail.in",
    });

    customerB = await CustomerModel.create({
      businessId: bizB._id,
      name: "Beta Exclusive Client",
      email: "client@betacorp.in",
    });

    supplierA = await SupplierModel.create({
      businessId: bizA._id,
      name: "Surat Textile Mills",
      email: "accounts@surattextiles.in",
    });

    supplierB = await SupplierModel.create({
      businessId: bizB._id,
      name: "Beta Raw Materials Ltd",
      email: "sales@betaraw.in",
    });
  });

  after(async () => {
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      // Strictly drop only the ephemeral isolated test database
      if (mongoose.connection.name === ISOLATED_DB_NAME) {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.disconnect();
    }
  });

  describe("1. Unauthorized Business Access & Role Enforcement", () => {
    it("should allow authorized business member and reject non-members or insufficient roles", async () => {
      const membership = await verifyBusinessAccess({
        userId: ownerUserAId,
        businessId: bizA._id,
        allowedRoles: ["OWNER", "ADMIN"],
      });
      assert.equal(membership.role, "OWNER");

      // Outsider user attempting to access bizA
      await assert.rejects(
        async () =>
          verifyBusinessAccess({
            userId: outsiderUserId,
            businessId: bizA._id,
          }),
        (err) => {
          assert.equal(err.code, "FORBIDDEN_BUSINESS_ACCESS");
          assert.equal(err.status, 403);
          return true;
        }
      );

      // Owner of bizA attempting to access bizB
      await assert.rejects(
        async () =>
          verifyBusinessAccess({
            userId: ownerUserAId,
            businessId: bizB._id,
          }),
        (err) => {
          assert.equal(err.code, "FORBIDDEN_BUSINESS_ACCESS");
          assert.equal(err.status, 403);
          return true;
        }
      );

      // VIEWER attempting an OWNER/ADMIN operation in bizA
      await assert.rejects(
        async () =>
          verifyBusinessAccess({
            userId: viewerUserAId,
            businessId: bizA._id,
            allowedRoles: ["OWNER", "ADMIN"],
          }),
        (err) => {
          assert.equal(err.code, "INSUFFICIENT_ROLE_PERMISSIONS");
          assert.equal(err.status, 403);
          return true;
        }
      );
    });
  });

  describe("2. Cross-Business Reference Rejection", () => {
    it("should reject creating an Invoice in Business A that references Business B's Customer", async () => {
      await assert.rejects(
        async () =>
          createInvoice({
            businessId: bizA._id,
            customerId: customerB._id, // Foreign customer!
            invoiceNumber: "INV-CROSS-001",
            issueDate: new Date("2026-10-01T00:00:00.000Z"),
            dueDate: new Date("2026-10-15T00:00:00.000Z"),
            lineItems: [{ description: "Cotton Fabric", quantity: 10, unitPrice: 10000 }],
          }),
        (err) => {
          assert.equal(err.code, "CROSS_BUSINESS_REFERENCE_FORBIDDEN");
          assert.equal(err.status, 403);
          return true;
        }
      );
    });

    it("should reject creating a SupplierBill in Business A that references Business B's Supplier", async () => {
      await assert.rejects(
        async () =>
          createSupplierBill({
            businessId: bizA._id,
            supplierId: supplierB._id, // Foreign supplier!
            billNumber: "BILL-CROSS-001",
            issueDate: new Date("2026-10-01T00:00:00.000Z"),
            dueDate: new Date("2026-10-15T00:00:00.000Z"),
            lineItems: [{ description: "Yarn Spools", quantity: 5, unitPrice: 20000 }],
          }),
        (err) => {
          assert.equal(err.code, "CROSS_BUSINESS_REFERENCE_FORBIDDEN");
          assert.equal(err.status, 403);
          return true;
        }
      );
    });

    it("should reject recording a PaymentReceipt or SupplierBillPayment across business boundaries", async () => {
      const invoiceB = await createInvoice({
        businessId: bizB._id,
        customerId: customerB._id,
        invoiceNumber: "INV-B-100",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-20T00:00:00.000Z"),
        status: "ISSUED",
        lineItems: [{ description: "Service", quantity: 1, unitPrice: 50000 }],
      });

      const billB = await createSupplierBill({
        businessId: bizB._id,
        supplierId: supplierB._id,
        billNumber: "BILL-B-100",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-20T00:00:00.000Z"),
        status: "RECEIVED",
        lineItems: [{ description: "Supplies", quantity: 1, unitPrice: 50000 }],
      });

      // Business A attempting to record a receipt against Business B's invoice
      await assert.rejects(
        async () =>
          recordInvoicePayment(
            {
              businessId: bizA._id,
              invoiceId: invoiceB._id,
              amount: 25000,
              paymentDate: new Date(),
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "CROSS_BUSINESS_REFERENCE_FORBIDDEN");
          assert.equal(err.status, 403);
          return true;
        }
      );

      // Business A attempting to record a bill payment against Business B's supplier bill
      await assert.rejects(
        async () =>
          recordSupplierBillPayment(
            {
              businessId: bizA._id,
              supplierBillId: billB._id,
              amount: 25000,
              paymentDate: new Date(),
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "CROSS_BUSINESS_REFERENCE_FORBIDDEN");
          assert.equal(err.status, 403);
          return true;
        }
      );
    });
  });

  describe("3. Partial and Full Invoice Payments, Overpayment Rejection & Status Transitions", () => {
    it("should transition DRAFT -> ISSUED -> PARTIALLY_PAID -> PAID and reject overpayments", async () => {
      // 1. Create DRAFT invoice for ₹1,000.00 (100,000 paise)
      const draftInvoice = await createInvoice({
        businessId: bizA._id,
        customerId: customerA._id,
        invoiceNumber: "INV-A-001",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-30T00:00:00.000Z"),
        taxAmount: 10000, // ₹100.00
        lineItems: [
          { description: "Wholesale Textile Lot", quantity: 3, unitPrice: 30000 }, // ₹900.00
        ],
      });

      assert.equal(draftInvoice.status, "DRAFT");
      assert.equal(draftInvoice.subtotal, 90000);
      assert.equal(draftInvoice.totalAmount, 100000);

      // 2. Reject payment while invoice is still in DRAFT status
      await assert.rejects(
        async () =>
          recordInvoicePayment(
            {
              businessId: bizA._id,
              invoiceId: draftInvoice._id,
              amount: 40000,
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "INVOICE_NOT_ISSUED");
          return true;
        }
      );

      // 3. Issue the invoice (DRAFT -> ISSUED)
      const issuedInvoice = await issueInvoice({
        businessId: bizA._id,
        invoiceId: draftInvoice._id,
      });
      assert.equal(issuedInvoice.status, "ISSUED");

      // 4. Record first partial payment of ₹400.00 (40,000 paise) -> PARTIALLY_PAID
      const payment1 = await recordInvoicePayment(
        {
          businessId: bizA._id,
          invoiceId: issuedInvoice._id,
          amount: 40000,
          paymentDate: new Date("2026-10-05T00:00:00.000Z"),
          method: "UPI",
          reference: "UPI-101",
        },
        { sessionAdapter: createTestSessionAdapter() }
      );

      assert.equal(payment1.invoice.status, "PARTIALLY_PAID");
      assert.equal(payment1.amountReceivedPaise, 40000);
      assert.equal(payment1.outstandingAmountPaise, 60000);

      // 5. Reject overpayment of ₹700.00 (70,000 paise) when only ₹600.00 (60,000 paise) is outstanding
      await assert.rejects(
        async () =>
          recordInvoicePayment(
            {
              businessId: bizA._id,
              invoiceId: issuedInvoice._id,
              amount: 70000,
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "OVERPAYMENT_REJECTED");
          assert.equal(err.status, 400);
          assert.equal(err.details.outstandingAmountPaise, 60000);
          return true;
        }
      );

      // 6. Record remaining balance of ₹600.00 (60,000 paise) -> PAID
      const payment2 = await recordInvoicePayment(
        {
          businessId: bizA._id,
          invoiceId: issuedInvoice._id,
          amount: 60000,
          paymentDate: new Date("2026-10-12T00:00:00.000Z"),
          method: "BANK_TRANSFER",
          reference: "NEFT-202",
        },
        { sessionAdapter: createTestSessionAdapter() }
      );

      assert.equal(payment2.invoice.status, "PAID");
      assert.equal(payment2.amountReceivedPaise, 100000);
      assert.equal(payment2.outstandingAmountPaise, 0);

      // 7. Reject any additional payment on an already PAID invoice
      await assert.rejects(
        async () =>
          recordInvoicePayment(
            {
              businessId: bizA._id,
              invoiceId: issuedInvoice._id,
              amount: 100,
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "INVOICE_ALREADY_PAID");
          return true;
        }
      );

      // 8. Verify persisted receipts summary
      const summary = await getInvoicePaymentSummary({
        businessId: bizA._id,
        invoiceId: issuedInvoice._id,
      });
      assert.equal(summary.receiptCount, 2);
      assert.equal(summary.amountReceivedPaise, 100000);
      assert.equal(summary.outstandingAmountPaise, 0);
    });
  });

  describe("4. Partial and Full Supplier Bill Payments, Overpayment Rejection & Status Transitions", () => {
    it("should transition DRAFT -> RECEIVED -> PARTIALLY_PAID -> PAID and reject overpayments", async () => {
      const draftBill = await createSupplierBill({
        businessId: bizA._id,
        supplierId: supplierA._id,
        billNumber: "SUP-BILL-001",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-25T00:00:00.000Z"),
        taxAmount: 20000,
        lineItems: [
          { description: "Raw Cotton Dyed", quantity: 4, unitPrice: 45000 }, // 180,000 paise
        ],
      });

      assert.equal(draftBill.status, "DRAFT");
      assert.equal(draftBill.totalAmount, 200000);

      // Reject payment while DRAFT
      await assert.rejects(
        async () =>
          recordSupplierBillPayment(
            {
              businessId: bizA._id,
              supplierBillId: draftBill._id,
              amount: 50000,
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "BILL_NOT_RECEIVED");
          return true;
        }
      );

      // Transition DRAFT -> RECEIVED
      const receivedBill = await receiveSupplierBill({
        businessId: bizA._id,
        supplierBillId: draftBill._id,
      });
      assert.equal(receivedBill.status, "RECEIVED");

      // Record first partial payment (75,000 paise) -> PARTIALLY_PAID
      const pay1 = await recordSupplierBillPayment(
        {
          businessId: bizA._id,
          supplierBillId: receivedBill._id,
          amount: 75000,
          method: "UPI",
        },
        { sessionAdapter: createTestSessionAdapter() }
      );
      assert.equal(pay1.supplierBill.status, "PARTIALLY_PAID");
      assert.equal(pay1.amountPaidPaise, 75000);
      assert.equal(pay1.outstandingAmountPaise, 125000);

      // Reject overpayment (150,000 paise > 125,000 paise outstanding)
      await assert.rejects(
        async () =>
          recordSupplierBillPayment(
            {
              businessId: bizA._id,
              supplierBillId: receivedBill._id,
              amount: 150000,
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "OVERPAYMENT_REJECTED");
          assert.equal(err.details.outstandingAmountPaise, 125000);
          return true;
        }
      );

      // Record second full-settlement payment (125,000 paise) -> PAID
      const pay2 = await recordSupplierBillPayment(
        {
          businessId: bizA._id,
          supplierBillId: receivedBill._id,
          amount: 125000,
          method: "BANK_TRANSFER",
        },
        { sessionAdapter: createTestSessionAdapter() }
      );
      assert.equal(pay2.supplierBill.status, "PAID");
      assert.equal(pay2.amountPaidPaise, 200000);
      assert.equal(pay2.outstandingAmountPaise, 0);
    });
  });

  describe("5. Cancelled-Document Restrictions & Historical Payment Preservation", () => {
    it("should reject payments against CANCELLED invoices/bills and forbid cancelling documents that have recorded payments", async () => {
      // 1. Create and cancel an unpaid invoice
      const unpaidInvoice = await createInvoice({
        businessId: bizA._id,
        customerId: customerA._id,
        invoiceNumber: "INV-CANCEL-01",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-15T00:00:00.000Z"),
        status: "ISSUED",
        lineItems: [{ description: "Item", quantity: 1, unitPrice: 50000 }],
      });

      const cancelledInv = await cancelInvoice({
        businessId: bizA._id,
        invoiceId: unpaidInvoice._id,
      });
      assert.equal(cancelledInv.status, "CANCELLED");

      // Reject payment against CANCELLED invoice
      await assert.rejects(
        async () =>
          recordInvoicePayment(
            {
              businessId: bizA._id,
              invoiceId: cancelledInv._id,
              amount: 10000,
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "INVOICE_CANCELLED");
          return true;
        }
      );

      // 2. Create an invoice, record a partial payment, and verify it CANNOT be cancelled
      const partialInvoice = await createInvoice({
        businessId: bizA._id,
        customerId: customerA._id,
        invoiceNumber: "INV-NO-CANCEL-02",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-15T00:00:00.000Z"),
        status: "ISSUED",
        lineItems: [{ description: "Item", quantity: 1, unitPrice: 50000 }],
      });

      await recordInvoicePayment(
        {
          businessId: bizA._id,
          invoiceId: partialInvoice._id,
          amount: 20000,
        },
        { sessionAdapter: createTestSessionAdapter() }
      );

      await assert.rejects(
        async () =>
          cancelInvoice({
            businessId: bizA._id,
            invoiceId: partialInvoice._id,
          }),
        (err) => {
          assert.equal(err.code, "CANNOT_CANCEL_PAID_OR_PARTIAL_INVOICE");
          return true;
        }
      );

      // 3. Create and cancel an unpaid supplier bill, then reject payment against it
      const unpaidBill = await createSupplierBill({
        businessId: bizA._id,
        supplierId: supplierA._id,
        billNumber: "BILL-CANCEL-01",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-15T00:00:00.000Z"),
        status: "RECEIVED",
        lineItems: [{ description: "Supply", quantity: 1, unitPrice: 50000 }],
      });

      const cancelledBill = await cancelSupplierBill({
        businessId: bizA._id,
        supplierBillId: unpaidBill._id,
      });
      assert.equal(cancelledBill.status, "CANCELLED");

      await assert.rejects(
        async () =>
          recordSupplierBillPayment(
            {
              businessId: bizA._id,
              supplierBillId: cancelledBill._id,
              amount: 10000,
            },
            { sessionAdapter: createTestSessionAdapter() }
          ),
        (err) => {
          assert.equal(err.code, "BILL_CANCELLED");
          return true;
        }
      );
    });
  });

  describe("6. Concurrent Payment Attempts & Race Condition Prevention", () => {
    it("should serialize two simultaneous payment requests on the same invoice so total receipts never exceed outstanding balance", async () => {
      const raceInvoice = await createInvoice({
        businessId: bizA._id,
        customerId: customerA._id,
        invoiceNumber: "INV-RACE-001",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-30T00:00:00.000Z"),
        status: "ISSUED",
        lineItems: [
          { description: "Concurrent Test Batch", quantity: 1, unitPrice: 100000 }, // ₹1,000.00
        ],
      });

      // Fire two concurrent ₹600.00 (60,000 paise) payment requests simultaneously
      const [res1, res2] = await Promise.allSettled([
        recordInvoicePayment(
          {
            businessId: bizA._id,
            invoiceId: raceInvoice._id,
            amount: 60000,
            reference: "CONCURRENT-1",
          },
          { sessionAdapter: createTestSessionAdapter() }
        ),
        recordInvoicePayment(
          {
            businessId: bizA._id,
            invoiceId: raceInvoice._id,
            amount: 60000,
            reference: "CONCURRENT-2",
          },
          { sessionAdapter: createTestSessionAdapter() }
        ),
      ]);

      const fulfilled = [res1, res2].filter((r) => r.status === "fulfilled");
      const rejected = [res1, res2].filter((r) => r.status === "rejected");

      assert.equal(fulfilled.length, 1, "Exactly one concurrent payment must succeed");
      assert.equal(rejected.length, 1, "The second concurrent payment must be rejected");
      assert.equal(rejected[0].reason.code, "OVERPAYMENT_REJECTED");

      const summary = await getInvoicePaymentSummary({
        businessId: bizA._id,
        invoiceId: raceInvoice._id,
      });
      assert.equal(summary.receiptCount, 1);
      assert.equal(summary.amountReceivedPaise, 60000);
      assert.equal(summary.outstandingAmountPaise, 40000);
      assert.equal(summary.invoice.status, "PARTIALLY_PAID");
    });
  });

  describe("7. Transaction Failure, Rollback & Standalone Topology Fail-Safe", () => {
    it("should fail safely with 503 TRANSACTION_UNSUPPORTED when native MongoDB transactions are requested on a standalone mongod node", async () => {
      const inv = await createInvoice({
        businessId: bizA._id,
        customerId: customerA._id,
        invoiceNumber: "INV-TX-STANDALONE",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-25T00:00:00.000Z"),
        status: "ISSUED",
        lineItems: [{ description: "Item", quantity: 1, unitPrice: 50000 }],
      });

      // Calling recordInvoicePayment without sessionAdapter against standalone local mongod
      // must refuse to silently execute an unsafe non-transactional write
      await assert.rejects(
        async () =>
          recordInvoicePayment({
            businessId: bizA._id,
            invoiceId: inv._id,
            amount: 25000,
          }),
        (err) => {
          assert.equal(err.code, "TRANSACTION_UNSUPPORTED");
          assert.equal(err.status, 503);
          return true;
        }
      );

      // Verify zero receipts were written and invoice remains ISSUED
      const summary = await getInvoicePaymentSummary({
        businessId: bizA._id,
        invoiceId: inv._id,
      });
      assert.equal(summary.receiptCount, 0);
      assert.equal(summary.invoice.status, "ISSUED");
    });

    it("should abort transaction and roll back newly inserted receipt when parent document update fails or detects optimistic concurrency conflict", async () => {
      const inv = await createInvoice({
        businessId: bizA._id,
        customerId: customerA._id,
        invoiceNumber: "INV-TX-ROLLBACK",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-25T00:00:00.000Z"),
        status: "ISSUED",
        lineItems: [{ description: "Rollback Item", quantity: 1, unitPrice: 80000 }],
      });

      const adapter = createTestSessionAdapter();

      // Simulate a concurrent version bump (__v) occurring right before the parent invoice status update
      await assert.rejects(
        async () =>
          recordInvoicePayment(
            {
              businessId: bizA._id,
              invoiceId: inv._id,
              amount: 30000,
            },
            {
              sessionAdapter: adapter,
              beforeParentUpdateHook: async () => {
                await InvoiceModel.updateOne(
                  { _id: inv._id },
                  { $inc: { __v: 1 } }
                );
              },
            }
          ),
        (err) => {
          assert.equal(err.code, "CONCURRENT_PAYMENT_CONFLICT");
          assert.equal(err.status, 409);
          return true;
        }
      );

      assert.equal(adapter.state.aborted, true, "Transaction must be aborted");
      assert.equal(adapter.state.committed, false, "Transaction must not commit");

      // Verify the inserted PaymentReceipt was rolled back completely
      const summary = await getInvoicePaymentSummary({
        businessId: bizA._id,
        invoiceId: inv._id,
      });
      assert.equal(
        summary.receiptCount,
        0,
        "Rolled-back payment receipt must not remain in collection"
      );
      assert.equal(summary.amountReceivedPaise, 0);
      assert.equal(summary.invoice.status, "ISSUED");
    });
  });

  describe("8. BusinessSchema Monetary-Unit Alignment & Legacy Compatibility", () => {
    it("should store Business openingCashBalance and safetyThreshold in integer paise and enforce explicit conversion boundaries for legacy records", async () => {
      const defaultBiz = new BusinessModel({
        name: "Default Paise Business",
      });
      await defaultBiz.validate();

      assert.equal(defaultBiz.monetaryUnit, "PAISE");
      assert.equal(defaultBiz.openingCashBalance, 0);
      assert.equal(
        defaultBiz.safetyThreshold,
        5000000,
        "Default safetyThreshold must be 5,000,000 paise (₹50,000.00)"
      );

      const resolvedPaise = resolveBusinessMonetaryAmounts(defaultBiz);
      assert.equal(resolvedPaise.openingCashBalancePaise, 0);
      assert.equal(resolvedPaise.safetyThresholdPaise, 5000000);
      assert.equal(resolvedPaise.convertedFromLegacy, false);

      // Legacy pre-Phase-2B record without PAISE unit (e.g. ₹10,000 opening, ₹50,000 threshold in major units)
      const legacyRecord = {
        name: "Legacy Phase 1 Business",
        currency: "INR",
        monetaryUnit: "MAJOR_LEGACY",
        openingCashBalance: 10000,
        safetyThreshold: 50000,
      };

      // Must NOT silently reinterpret 50000 rupees as 50000 paise (₹500)
      assert.throws(
        () => resolveBusinessMonetaryAmounts(legacyRecord),
        (err) => {
          assert.equal(err.code, "LEGACY_MONETARY_UNIT_CONVERSION_REQUIRED");
          return true;
        }
      );

      // Explicit conversion via allowAutoConvertLegacy or convertLegacyBusinessToPaise
      const converted = resolveBusinessMonetaryAmounts(legacyRecord, {
        allowAutoConvertLegacy: true,
      });
      assert.equal(converted.openingCashBalancePaise, 1000000);
      assert.equal(converted.safetyThresholdPaise, 5000000);
      assert.equal(converted.convertedFromLegacy, true);

      convertLegacyBusinessToPaise(legacyRecord);
      assert.equal(legacyRecord.monetaryUnit, "PAISE");
      assert.equal(legacyRecord.openingCashBalance, 1000000);
      assert.equal(legacyRecord.safetyThreshold, 5000000);
    });
  });
});
