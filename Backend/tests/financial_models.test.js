const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel, INVOICE_STATUSES } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const {
  SupplierBillModel,
  SUPPLIER_BILL_STATUSES,
} = require("../model/SupplierBillModel");
const {
  SupplierBillPaymentModel,
} = require("../model/SupplierBillPaymentModel");
const {
  OperatingExpenseModel,
  OPERATING_EXPENSE_STATUSES,
} = require("../model/OperatingExpenseModel");
const {
  rupeesToPaise,
  paiseToRupees,
  computeDocumentTotals,
} = require("../utils/monetary");

const validBusinessId = new mongoose.Types.ObjectId();
const validCustomerId = new mongoose.Types.ObjectId();
const validSupplierId = new mongoose.Types.ObjectId();
const validInvoiceId = new mongoose.Types.ObjectId();
const validBillId = new mongoose.Types.ObjectId();

describe("Phase 2A: Core Financial Data Models & Schema Validation Suite", () => {
  describe("1. Missing businessId Rejection Across All Financial Entities", () => {
    it("should reject Customer, Supplier, Invoice, PaymentReceipt, SupplierBill, SupplierBillPayment, and OperatingExpense when businessId is missing", async () => {
      const issueDate = new Date("2026-10-01T00:00:00.000Z");
      const dueDate = new Date("2026-10-15T00:00:00.000Z");

      const entities = [
        {
          label: "Customer",
          doc: new CustomerModel({ name: "Metro Traders" }),
        },
        {
          label: "Supplier",
          doc: new SupplierModel({ name: "Apex Packaging" }),
        },
        {
          label: "Invoice",
          doc: new InvoiceModel({
            customerId: validCustomerId,
            invoiceNumber: "INV-001",
            issueDate,
            dueDate,
            lineItems: [{ description: "Goods", quantity: 2, unitPrice: 50000 }],
          }),
        },
        {
          label: "PaymentReceipt",
          doc: new PaymentReceiptModel({
            invoiceId: validInvoiceId,
            amount: 50000,
            paymentDate: issueDate,
          }),
        },
        {
          label: "SupplierBill",
          doc: new SupplierBillModel({
            supplierId: validSupplierId,
            billNumber: "BILL-101",
            issueDate,
            dueDate,
            lineItems: [{ description: "Raw Material", quantity: 5, unitPrice: 20000 }],
          }),
        },
        {
          label: "SupplierBillPayment",
          doc: new SupplierBillPaymentModel({
            supplierBillId: validBillId,
            amount: 50000,
            paymentDate: issueDate,
          }),
        },
        {
          label: "OperatingExpense",
          doc: new OperatingExpenseModel({
            description: "Warehouse Rent",
            category: "RENT",
            amount: 2500000,
            expenseDate: issueDate,
            status: "UNPAID",
          }),
        },
      ];

      for (const { label, doc } of entities) {
        await assert.rejects(
          async () => doc.validate(),
          (err) => {
            assert.ok(
              err.errors && err.errors.businessId,
              `${label} must fail validation on missing businessId`
            );
            return true;
          }
        );
      }
    });
  });

  describe("2. Customer & Supplier Validation and Optional Contact Fields", () => {
    it("should allow Customer and Supplier without email or phone and normalize optional fields", async () => {
      const customer = new CustomerModel({
        businessId: validBusinessId,
        name: "  local kirana store  ",
        email: "   ",
        phone: "",
      });
      await customer.validate();
      assert.equal(customer.name, "local kirana store");
      assert.equal(customer.email, undefined);
      assert.equal(customer.phone, undefined);
      assert.equal(customer.isActive, true);

      const supplier = new SupplierModel({
        businessId: validBusinessId,
        name: "  Bharat Logistics  ",
        email: "  Accounts@BharatLogistics.IN ",
      });
      await supplier.validate();
      assert.equal(supplier.name, "Bharat Logistics");
      assert.equal(supplier.email, "accounts@bharatlogistics.in");
      assert.equal(supplier.isActive, true);
    });

    it("should reject Customer or Supplier with missing name or malformed email", async () => {
      const badCustomer = new CustomerModel({
        businessId: validBusinessId,
        name: "   ",
        email: "not-an-email",
      });

      await assert.rejects(
        async () => badCustomer.validate(),
        (err) => {
          assert.ok(err.errors.name, "Missing customer name must fail");
          assert.ok(err.errors.email, "Invalid customer email must fail");
          return true;
        }
      );
    });

    it("should NOT define a global unique constraint on Customer or Supplier email", () => {
      const customerIndexes = CustomerModel.schema.indexes();
      const supplierIndexes = SupplierModel.schema.indexes();

      const hasUniqueEmail = (indexes) =>
        indexes.some(([fields, opts]) => fields.email && opts && opts.unique);

      assert.equal(hasUniqueEmail(customerIndexes), false);
      assert.equal(hasUniqueEmail(supplierIndexes), false);
    });
  });

  describe("3. Monetary Precision (Paise Integer Minor Units) & Invalid Amount/Date Rejection", () => {
    it("should accurately convert Rupees to Paise and compute document totals in integer minor units", () => {
      assert.equal(rupeesToPaise(1250.5), 125050);
      assert.equal(paiseToRupees(125050), 1250.5);

      const totals = computeDocumentTotals(
        [
          { quantity: 3, unitPrice: 15025 }, // 3 * ₹150.25 = 45075 paise
          { quantity: 1.5, unitPrice: 20000 }, // 1.5 * ₹200.00 = 30000 paise
        ],
        13514 // ₹135.14 GST in paise
      );

      assert.equal(totals.subtotal, 75075);
      assert.equal(totals.taxAmount, 13514);
      assert.equal(totals.totalAmount, 88589);
    });

    it("should derive Invoice subtotal and totalAmount automatically and reject tampered totals", async () => {
      const issueDate = new Date("2026-10-01T00:00:00.000Z");
      const dueDate = new Date("2026-10-31T00:00:00.000Z");

      const validInvoice = new InvoiceModel({
        businessId: validBusinessId,
        customerId: validCustomerId,
        invoiceNumber: " inv-2026-001 ",
        issueDate,
        dueDate,
        taxAmount: 18000, // ₹180.00
        lineItems: [
          { description: "Wholesale Cotton Bale", quantity: 2, unitPrice: 50000 }, // ₹1,000.00
        ],
      });

      await validInvoice.validate();
      assert.equal(validInvoice.invoiceNumber, "INV-2026-001");
      assert.equal(validInvoice.subtotal, 100000);
      assert.equal(validInvoice.totalAmount, 118000);
      assert.equal(validInvoice.status, "DRAFT");

      // Tampered totalAmount must be rejected
      const tamperedInvoice = new InvoiceModel({
        businessId: validBusinessId,
        customerId: validCustomerId,
        invoiceNumber: "INV-2026-002",
        issueDate,
        dueDate,
        taxAmount: 18000,
        totalAmount: 50000, // Mismatched client-supplied total
        lineItems: [
          { description: "Wholesale Cotton Bale", quantity: 2, unitPrice: 50000 },
        ],
      });

      await assert.rejects(
        async () => tamperedInvoice.validate(),
        (err) => {
          assert.ok(err.errors.totalAmount, "Tampered totalAmount must be rejected");
          return true;
        }
      );
    });

    it("should reject floating-point amounts, negative unit prices, zero quantities, and dueDate earlier than issueDate", async () => {
      const issueDate = new Date("2026-10-15T00:00:00.000Z");
      const earlierDueDate = new Date("2026-10-01T00:00:00.000Z");

      const invalidInvoice = new InvoiceModel({
        businessId: validBusinessId,
        customerId: validCustomerId,
        invoiceNumber: "INV-BAD-01",
        issueDate,
        dueDate: earlierDueDate,
        lineItems: [
          {
            description: "Invalid float price and zero qty",
            quantity: 0,
            unitPrice: 199.99, // Float instead of integer minor units
          },
        ],
      });

      await assert.rejects(
        async () => invalidInvoice.validate(),
        (err) => {
          assert.ok(err.errors.dueDate, "dueDate earlier than issueDate must fail");
          assert.ok(
            err.errors["lineItems.0.quantity"],
            "Zero quantity must fail validation"
          );
          assert.ok(
            err.errors["lineItems.0.unitPrice"],
            "Non-integer unitPrice must fail validation"
          );
          return true;
        }
      );
    });
  });

  describe("4. Invoice Uniqueness Index & Partial Receipt Representation", () => {
    it("should enforce compound unique index { businessId: 1, invoiceNumber: 1 } on InvoiceSchema", () => {
      const indexes = InvoiceModel.schema.indexes();
      const hasCompoundUnique = indexes.some(
        ([fields, options]) =>
          fields.businessId === 1 &&
          fields.invoiceNumber === 1 &&
          options.unique === true
      );
      assert.equal(
        hasCompoundUnique,
        true,
        "InvoiceSchema must define unique compound index on { businessId: 1, invoiceNumber: 1 }"
      );
    });

    it("should NOT store a mutable amountPaid field on InvoiceSchema and should support multiple partial PaymentReceipts", async () => {
      assert.equal(
        InvoiceModel.schema.path("amountPaid"),
        undefined,
        "InvoiceSchema must not include a freely editable amountPaid field"
      );

      const receipt1 = new PaymentReceiptModel({
        businessId: validBusinessId,
        invoiceId: validInvoiceId,
        amount: 40000, // ₹400.00 first partial payment
        paymentDate: new Date("2026-10-05T00:00:00.000Z"),
        method: "UPI",
        reference: "UPI-REF-1001",
      });

      const receipt2 = new PaymentReceiptModel({
        businessId: validBusinessId,
        invoiceId: validInvoiceId,
        amount: 60000, // ₹600.00 second partial payment against same invoice
        paymentDate: new Date("2026-10-12T00:00:00.000Z"),
        method: "BANK_TRANSFER",
        reference: "NEFT-REF-2002",
      });

      await receipt1.validate();
      await receipt2.validate();
      assert.equal(receipt1.amount + receipt2.amount, 100000);

      // Verify zero or negative receipt amount is rejected
      const zeroReceipt = new PaymentReceiptModel({
        businessId: validBusinessId,
        invoiceId: validInvoiceId,
        amount: 0,
        paymentDate: new Date(),
      });
      await assert.rejects(
        async () => zeroReceipt.validate(),
        (err) => {
          assert.ok(err.errors.amount, "Zero payment receipt amount must be rejected");
          return true;
        }
      );
    });
  });

  describe("5. SupplierBill, SupplierBillPayment & OperatingExpense Distinction", () => {
    it("should define partial compound unique index on SupplierBill { businessId, supplierId, billNumber } and normalize blank billNumber", async () => {
      const indexes = SupplierBillModel.schema.indexes();
      const billUniqueIdx = indexes.find(
        ([fields, options]) =>
          fields.businessId === 1 &&
          fields.supplierId === 1 &&
          fields.billNumber === 1 &&
          options.unique === true
      );

      assert.ok(billUniqueIdx, "SupplierBill must define compound unique index");
      assert.deepEqual(billUniqueIdx[1].partialFilterExpression, {
        billNumber: { $type: "string" },
      });

      const unnumberedBill = new SupplierBillModel({
        businessId: validBusinessId,
        supplierId: validSupplierId,
        billNumber: "   ", // Blank string must normalize to undefined
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-20T00:00:00.000Z"),
        lineItems: [{ description: "Packaging Boxes", quantity: 100, unitPrice: 1500 }],
      });

      await unnumberedBill.validate();
      assert.equal(unnumberedBill.billNumber, undefined);
      assert.equal(unnumberedBill.totalAmount, 150000);
    });

    it("should validate status enums across Invoice, SupplierBill, and OperatingExpense", async () => {
      assert.deepEqual(INVOICE_STATUSES, [
        "DRAFT",
        "ISSUED",
        "PARTIALLY_PAID",
        "PAID",
        "CANCELLED",
      ]);
      assert.deepEqual(SUPPLIER_BILL_STATUSES, [
        "DRAFT",
        "RECEIVED",
        "PARTIALLY_PAID",
        "PAID",
        "CANCELLED",
      ]);
      assert.deepEqual(OPERATING_EXPENSE_STATUSES, [
        "UNPAID",
        "PAID",
        "CANCELLED",
      ]);

      const badStatusExpense = new OperatingExpenseModel({
        businessId: validBusinessId,
        description: "Electricity Bill",
        category: "UTILITIES",
        amount: 450000,
        expenseDate: new Date(),
        status: "INVALID_STATUS",
      });

      await assert.rejects(
        async () => badStatusExpense.validate(),
        (err) => {
          assert.ok(err.errors.status, "Invalid status enum must be rejected");
          return true;
        }
      );
    });

    it("should keep OperatingExpense distinct from SupplierBill and enforce paymentDate rules for PAID vs UNPAID expenses", async () => {
      assert.equal(
        OperatingExpenseModel.schema.path("supplierBillId"),
        undefined,
        "OperatingExpense must not link to supplierBillId"
      );

      // 1. PAID expense without paymentDate -> REJECTED
      const paidWithoutDate = new OperatingExpenseModel({
        businessId: validBusinessId,
        description: "Monthly Warehouse Rent",
        category: "RENT",
        amount: 2500000,
        expenseDate: new Date("2026-10-01T00:00:00.000Z"),
        status: "PAID",
      });

      await assert.rejects(
        async () => paidWithoutDate.validate(),
        (err) => {
          assert.ok(
            err.errors.paymentDate,
            "PAID operating expense without paymentDate must fail"
          );
          return true;
        }
      );

      // 2. UNPAID expense with paymentDate -> REJECTED
      const unpaidWithDate = new OperatingExpenseModel({
        businessId: validBusinessId,
        description: "Upcoming Audit Fee",
        category: "PROFESSIONAL_SERVICES",
        amount: 1000000,
        expenseDate: new Date("2026-10-01T00:00:00.000Z"),
        status: "UNPAID",
        paymentDate: new Date("2026-10-02T00:00:00.000Z"),
      });

      await assert.rejects(
        async () => unpaidWithDate.validate(),
        (err) => {
          assert.ok(
            err.errors.paymentDate,
            "UNPAID operating expense with paymentDate must fail"
          );
          return true;
        }
      );

      // 3. Valid PAID expense with paymentDate -> ACCEPTED
      const validPaidExpense = new OperatingExpenseModel({
        businessId: validBusinessId,
        description: "Monthly Warehouse Rent",
        category: "RENT",
        amount: 2500000,
        expenseDate: new Date("2026-10-01T00:00:00.000Z"),
        status: "PAID",
        paymentDate: new Date("2026-10-01T00:00:00.000Z"),
        paymentMethod: "BANK_TRANSFER",
      });

      await validPaidExpense.validate();
      assert.equal(validPaidExpense.status, "PAID");
    });
  });
});
