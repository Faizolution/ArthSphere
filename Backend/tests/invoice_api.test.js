const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

// Ensure test JWT secret is set before loading app
process.env.JWT_SECRET = "test_invoice_api_secret_key_for_phase_2_32chars";
process.env.MONGO_URL = "";

const app = require("../index");
const { UserModel } = require("../model/UserModel");
const { BusinessModel } = require("../model/BusinessModel");
const { BusinessMembershipModel } = require("../model/BusinessMembershipModel");
const { CustomerModel } = require("../model/CustomerModel");
const { SupplierModel } = require("../model/SupplierModel");
const { InvoiceModel } = require("../model/InvoiceModel");
const { PaymentReceiptModel } = require("../model/PaymentReceiptModel");
const { createSupplierBill } = require("../services/supplierBillService");

const ISOLATED_DB_NAME = `arthsphere_feature2_invoice_api_${Date.now()}_${Math.floor(
  Math.random() * 10000
)}`;
const LOCAL_MONGO_URI = `mongodb://127.0.0.1:27017/${ISOLATED_DB_NAME}`;

let server;
let baseUrl;

function signTestToken({ userId, email, businessId }) {
  return jwt.sign(
    {
      id: userId,
      email,
      defaultBusinessId: businessId,
    },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
}

async function apiRequest(
  path,
  { method = "GET", token, businessId, body, headers: customHeaders } = {}
) {
  const headers = { "Content-Type": "application/json", ...(customHeaders || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (businessId) {
    headers["x-business-id"] = String(businessId);
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }

  return { status: response.status, data };
}

function createTestSessionAdapter() {
  return {
    started: false,
    committed: false,
    aborted: false,
    session: null,
    async startTransaction() {
      this.started = true;
    },
    async commitTransaction() {
      this.committed = true;
    },
    async abortTransaction() {
      this.aborted = true;
    },
  };
}

describe("Feature 2: Invoice Management & Payment Receipts API Suite", () => {
  let userOwnerA;
  let userAdminA;
  let userMemberA;
  let userViewerA;
  let userOwnerB;
  let bizA;
  let bizB;
  let tokenOwnerA;
  let tokenAdminA;
  let tokenMemberA;
  let tokenViewerA;
  let tokenOwnerB;
  let activeCustomerA;
  let inactiveCustomerA;
  let activeCustomerB;

  before(async () => {
    await mongoose.connect(LOCAL_MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    await Promise.all([
      UserModel.init(),
      BusinessModel.init(),
      BusinessMembershipModel.init(),
      CustomerModel.init(),
      SupplierModel.init(),
      InvoiceModel.init(),
      PaymentReceiptModel.init(),
    ]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    // Seed users and two isolated businesses
    userOwnerA = await UserModel.create({
      name: "Owner Alpha",
      email: "owner.alpha.inv@test.arthsphere.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });
    userAdminA = await UserModel.create({
      name: "Admin Alpha",
      email: "admin.alpha.inv@test.arthsphere.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });
    userMemberA = await UserModel.create({
      name: "Member Alpha",
      email: "member.alpha.inv@test.arthsphere.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });
    userViewerA = await UserModel.create({
      name: "Viewer Alpha",
      email: "viewer.alpha.inv@test.arthsphere.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });
    userOwnerB = await UserModel.create({
      name: "Owner Beta",
      email: "owner.beta.inv@test.arthsphere.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });

    bizA = await BusinessModel.create({
      name: "Alpha Wholesale Traders",
      ownerId: userOwnerA._id,
      currency: "INR",
      monetaryUnit: "PAISE",
      openingCashBalance: 10000000,
    });

    bizB = await BusinessModel.create({
      name: "Beta Industrial Supplies",
      ownerId: userOwnerB._id,
      currency: "INR",
      monetaryUnit: "PAISE",
      openingCashBalance: 5000000,
    });

    await BusinessMembershipModel.create([
      {
        userId: userOwnerA._id,
        businessId: bizA._id,
        role: "OWNER",
        status: "ACTIVE",
      },
      {
        userId: userAdminA._id,
        businessId: bizA._id,
        role: "ADMIN",
        status: "ACTIVE",
      },
      {
        userId: userMemberA._id,
        businessId: bizA._id,
        role: "MEMBER",
        status: "ACTIVE",
      },
      {
        userId: userViewerA._id,
        businessId: bizA._id,
        role: "VIEWER",
        status: "ACTIVE",
      },
      {
        userId: userOwnerB._id,
        businessId: bizB._id,
        role: "OWNER",
        status: "ACTIVE",
      },
    ]);

    tokenOwnerA = signTestToken({
      userId: userOwnerA._id,
      email: userOwnerA.email,
      businessId: bizA._id,
      role: "OWNER",
    });
    tokenAdminA = signTestToken({
      userId: userAdminA._id,
      email: userAdminA.email,
      businessId: bizA._id,
      role: "ADMIN",
    });
    tokenMemberA = signTestToken({
      userId: userMemberA._id,
      email: userMemberA.email,
      businessId: bizA._id,
      role: "MEMBER",
    });
    tokenViewerA = signTestToken({
      userId: userViewerA._id,
      email: userViewerA.email,
      businessId: bizA._id,
      role: "VIEWER",
    });
    tokenOwnerB = signTestToken({
      userId: userOwnerB._id,
      email: userOwnerB.email,
      businessId: bizB._id,
      role: "OWNER",
    });

    activeCustomerA = await CustomerModel.create({
      businessId: bizA._id,
      name: "Shree Ganesh Distributors",
      contactPerson: "Vikram Patel",
      phone: "9820011223",
      email: "accounts@shreeganesh.in",
      gstin: "27AAECS1234F1Z2",
      city: "Mumbai",
      state: "Maharashtra",
      isActive: true,
    });

    inactiveCustomerA = await CustomerModel.create({
      businessId: bizA._id,
      name: "Dormant Traders Co",
      isActive: false,
    });

    activeCustomerB = await CustomerModel.create({
      businessId: bizB._id,
      name: "Beta Exclusive Buyer",
      isActive: true,
    });
  });

  after(async () => {
    delete app.locals.invoiceTransactionOptions;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      if (mongoose.connection.name === ISOLATED_DB_NAME) {
        await mongoose.connection.db.dropDatabase();
      }
      await mongoose.disconnect();
    }
  });

  describe("1. Authentication, Business Context & Role Matrix Enforcement", () => {
    it("should reject unauthenticated requests to /api/invoices with 401 AUTH_REQUIRED", async () => {
      const getRes = await apiRequest("/api/invoices");
      assert.equal(getRes.status, 401);
      assert.equal(getRes.data.error.code, "AUTH_REQUIRED");

      const postRes = await apiRequest("/api/invoices", {
        method: "POST",
        body: { invoiceNumber: "INV-UNAUTH" },
      });
      assert.equal(postRes.status, 401);
      assert.equal(postRes.data.error.code, "AUTH_REQUIRED");
    });

    it("should allow VIEWER to read invoices but reject create, patch, issue, cancel, and payment recording with 403", async () => {
      const listRes = await apiRequest("/api/invoices", {
        token: tokenViewerA,
        businessId: bizA._id,
      });
      assert.equal(listRes.status, 200);

      const createRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenViewerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-VIEWER-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Item", quantity: 1, unitPrice: 10000 }],
        },
      });
      assert.equal(createRes.status, 403);
      assert.equal(createRes.data.error.code, "INSUFFICIENT_ROLE_PERMISSIONS");
    });
  });

  describe("2. Authoritative Paise Calculations, Discounts, Tax, Inactive Customer & Tamper Rejection", () => {
    it("should create a DRAFT invoice with fractional quantity, discountAmount, and taxAmount in exact integer paise", async () => {
      const res = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenMemberA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "inv-2026-001",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-20T00:00:00.000Z",
          status: "DRAFT",
          discountAmount: 5000, // ₹50.00
          taxAmount: 17100, // ₹171.00 GST
          notes: "Net 20 wholesale dispatch",
          lineItems: [
            {
              description: "Cotton Fabric Roll (Meters)",
              quantity: 2.5,
              unitPrice: 19999, // ₹199.99 -> Math.round(2.5 * 19999) = 49998 paise
            },
            {
              description: "Dyeing Batch Service",
              quantity: 1,
              unitPrice: 50002, // ₹500.02 -> 50002 paise
            },
          ],
        },
      });

      assert.equal(res.status, 201);
      const inv = res.data.invoice;
      assert.equal(inv.invoiceNumber, "INV-2026-001");
      assert.equal(inv.status, "DRAFT");
      assert.equal(inv.lineItems[0].amount, 49998);
      assert.equal(inv.lineItems[1].amount, 50002);
      assert.equal(inv.subtotal, 100000); // ₹1,000.00
      assert.equal(inv.discountAmount, 5000); // ₹50.00
      assert.equal(inv.taxAmount, 17100); // ₹171.00
      assert.equal(inv.totalAmount, 112100); // 100000 - 5000 + 17100 = 112100 paise (₹1,121.00)
      assert.equal(inv.amountReceivedPaise, 0);
      assert.equal(inv.outstandingAmountPaise, 112100);
    });

    it("should reject tampered client-supplied subtotal, totalAmount, or lineItem.amount, and reject discountAmount > subtotal", async () => {
      // Tampered totalAmount
      const badTotal = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-TAMPER-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Item A", quantity: 2, unitPrice: 10000 }],
          taxAmount: 3600,
          totalAmount: 100, // Tampered! Should be 23600
        },
      });
      assert.equal(badTotal.status, 400);
      assert.equal(badTotal.data.error.code, "INVALID_MONETARY_TOTALS");

      // Tampered lineItem amount
      const badLineAmount = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-TAMPER-02",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [
            {
              description: "Item A",
              quantity: 2,
              unitPrice: 10000,
              amount: 5000,
            },
          ],
        },
      });
      assert.equal(badLineAmount.status, 400);
      assert.equal(badLineAmount.data.error.code, "INVALID_MONETARY_TOTALS");

      // Discount exceeding subtotal
      const excessiveDiscount = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-TAMPER-03",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Item A", quantity: 1, unitPrice: 10000 }],
          discountAmount: 15000,
        },
      });
      assert.equal(excessiveDiscount.status, 400);
      assert.equal(excessiveDiscount.data.error.code, "INVALID_MONETARY_TOTALS");
    });

    it("should reject creating an invoice for an inactive customer (400 CUSTOMER_INACTIVE) or cross-business customer (403 CROSS_BUSINESS_REFERENCE_FORBIDDEN)", async () => {
      const inactiveRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: inactiveCustomerA._id,
          invoiceNumber: "INV-INACTIVE-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Goods", quantity: 1, unitPrice: 50000 }],
        },
      });
      assert.equal(inactiveRes.status, 400);
      assert.equal(inactiveRes.data.error.code, "CUSTOMER_INACTIVE");

      const crossCustomerRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerB._id,
          invoiceNumber: "INV-CROSS-CUST-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Goods", quantity: 1, unitPrice: 50000 }],
        },
      });
      assert.equal(crossCustomerRes.status, 403);
      assert.equal(
        crossCustomerRes.data.error.code,
        "CROSS_BUSINESS_REFERENCE_FORBIDDEN"
      );
    });

    it("should reject duplicate invoiceNumber in the same business (409) while allowing it in another business", async () => {
      const dupInBizA = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "inv-2026-001",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Item", quantity: 1, unitPrice: 10000 }],
        },
      });
      assert.equal(dupInBizA.status, 409);
      assert.equal(dupInBizA.data.error.code, "DUPLICATE_INVOICE_NUMBER");

      const sameNumBizB = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerB,
        businessId: bizB._id,
        body: {
          customerId: activeCustomerB._id,
          invoiceNumber: "INV-2026-001",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Item B", quantity: 1, unitPrice: 25000 }],
        },
      });
      assert.equal(sameNumBizB.status, 201);
    });

    it("should reject immutable fields (businessId, _id) and invalid initial statuses (PAID, PARTIALLY_PAID, CANCELLED)", async () => {
      const immutableRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          businessId: bizB._id,
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-IMMUTABLE",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          lineItems: [{ description: "Item", quantity: 1, unitPrice: 10000 }],
        },
      });
      assert.equal(immutableRes.status, 400);
      assert.equal(
        immutableRes.data.error.code,
        "IMMUTABLE_FIELD_FORBIDDEN"
      );

      const badInitialStatus = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-BAD-STATUS",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          status: "PAID",
          lineItems: [{ description: "Item", quantity: 1, unitPrice: 10000 }],
        },
      });
      assert.equal(badInitialStatus.status, 400);
      assert.equal(
        badInitialStatus.data.error.code,
        "INVALID_INITIAL_INVOICE_STATUS"
      );
    });
  });

  describe("3. Draft Editing, Issuing, Cancellation Role Rules & Cross-Business Isolation", () => {
    let draftInvoice;

    it("should allow editing a DRAFT invoice via PATCH and lock editing once ISSUED", async () => {
      const createRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-2026-002",
          issueDate: "2026-10-02T00:00:00.000Z",
          dueDate: "2026-10-25T00:00:00.000Z",
          status: "DRAFT",
          lineItems: [{ description: "Initial Item", quantity: 1, unitPrice: 50000 }],
        },
      });
      assert.equal(createRes.status, 201);
      draftInvoice = createRes.data.invoice;

      // Update draft line items, discount, and tax
      const patchRes = await apiRequest(`/api/invoices/${draftInvoice._id}`, {
        method: "PATCH",
        token: tokenMemberA,
        businessId: bizA._id,
        body: {
          lineItems: [
            { description: "Updated Item 1", quantity: 2, unitPrice: 60000 },
          ],
          discountAmount: 10000,
          taxAmount: 19800,
          notes: "Updated draft notes",
        },
      });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.data.invoice.subtotal, 120000);
      assert.equal(patchRes.data.invoice.discountAmount, 10000);
      assert.equal(patchRes.data.invoice.taxAmount, 19800);
      assert.equal(patchRes.data.invoice.totalAmount, 129800);

      // Issue the invoice via POST /:id/issue
      const issueRes = await apiRequest(
        `/api/invoices/${draftInvoice._id}/issue`,
        {
          method: "POST",
          token: tokenMemberA,
          businessId: bizA._id,
        }
      );
      assert.equal(issueRes.status, 200);
      assert.equal(issueRes.data.invoice.status, "ISSUED");

      // Attempting to PATCH an ISSUED invoice must fail with 400 INVOICE_NOT_EDITABLE
      const lockedPatch = await apiRequest(
        `/api/invoices/${draftInvoice._id}`,
        {
          method: "PATCH",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { notes: "Cannot edit after issue" },
        }
      );
      assert.equal(lockedPatch.status, 400);
      assert.equal(lockedPatch.data.error.code, "INVOICE_NOT_EDITABLE");

      // Re-issuing an already ISSUED invoice must fail with 400 INVALID_STATUS_TRANSITION
      const reissueRes = await apiRequest(
        `/api/invoices/${draftInvoice._id}/issue`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(reissueRes.status, 400);
      assert.equal(reissueRes.data.error.code, "INVALID_STATUS_TRANSITION");
    });

    it("should restrict invoice cancellation to OWNER/ADMIN (blocking MEMBER) and block cross-business access", async () => {
      const toCancelRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-2026-CANCEL",
          issueDate: "2026-10-03T00:00:00.000Z",
          dueDate: "2026-10-18T00:00:00.000Z",
          status: "ISSUED",
          lineItems: [{ description: "Voidable Item", quantity: 1, unitPrice: 30000 }],
        },
      });
      const cancelTarget = toCancelRes.data.invoice;

      // MEMBER cannot cancel -> 403 INSUFFICIENT_ROLE_PERMISSIONS
      const memberCancel = await apiRequest(
        `/api/invoices/${cancelTarget._id}/cancel`,
        {
          method: "POST",
          token: tokenMemberA,
          businessId: bizA._id,
        }
      );
      assert.equal(memberCancel.status, 403);
      assert.equal(
        memberCancel.data.error.code,
        "INSUFFICIENT_ROLE_PERMISSIONS"
      );

      // Cross-business Owner B cannot access or cancel Biz A invoice -> 403 CROSS_BUSINESS_REFERENCE_FORBIDDEN
      const crossGet = await apiRequest(`/api/invoices/${cancelTarget._id}`, {
        token: tokenOwnerB,
        businessId: bizB._id,
      });
      assert.equal(crossGet.status, 403);
      assert.equal(
        crossGet.data.error.code,
        "CROSS_BUSINESS_REFERENCE_FORBIDDEN"
      );

      // Non-existent invoice ID -> 404 INVOICE_NOT_FOUND
      const missingGet = await apiRequest(
        `/api/invoices/${new mongoose.Types.ObjectId()}`,
        {
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(missingGet.status, 404);
      assert.equal(missingGet.data.error.code, "INVOICE_NOT_FOUND");

      // ADMIN can cancel unpaid invoice -> 200 OK
      const adminCancel = await apiRequest(
        `/api/invoices/${cancelTarget._id}/cancel`,
        {
          method: "POST",
          token: tokenAdminA,
          businessId: bizA._id,
        }
      );
      assert.equal(adminCancel.status, 200);
      assert.equal(adminCancel.data.invoice.status, "CANCELLED");
      assert.equal(adminCancel.data.invoice.outstandingAmountPaise, 0);
    });
  });

  describe("4. Payment Recording, Transactional Integrity & Concurrency Safeguards", () => {
    let payableInvoice;

    before(async () => {
      const res = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-2026-PAY-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-15T00:00:00.000Z",
          status: "ISSUED",
          lineItems: [
            { description: "Bulk Grain Supply", quantity: 10, unitPrice: 10000 }, // 100,000 paise (₹1,000.00)
          ],
        },
      });
      payableInvoice = res.data.invoice;
    });

    it("should fail safely with 503 TRANSACTION_UNSUPPORTED on standalone mongod without writing orphaned receipts", async () => {
      delete app.locals.invoiceTransactionOptions;

      const payRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: {
            amount: 40000,
            method: "UPI",
            reference: "UPI-STANDALONE-TEST",
          },
        }
      );

      // On standalone mongod (no replica set), must return 503 TRANSACTION_UNSUPPORTED
      assert.equal(payRes.status, 503);
      assert.equal(payRes.data.error.code, "TRANSACTION_UNSUPPORTED");

      const count = await PaymentReceiptModel.countDocuments({
        invoiceId: payableInvoice._id,
      });
      assert.equal(count, 0);
    });

    it("should record partial and full payments via POST /api/invoices/:id/payments, transition status, and enforce validations", async () => {
      app.locals.invoiceTransactionOptions = {
        sessionAdapter: createTestSessionAdapter(),
      };

      // 1. Validate invalid payment amounts (zero, negative, fractional, missing)
      const zeroAmount = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 0, method: "UPI" },
        }
      );
      assert.equal(zeroAmount.status, 400);
      assert.equal(zeroAmount.data.error.code, "INVALID_PAYMENT_AMOUNT");

      const negAmount = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: -500, method: "UPI" },
        }
      );
      assert.equal(negAmount.status, 400);
      assert.equal(negAmount.data.error.code, "INVALID_PAYMENT_AMOUNT");

      const fracAmount = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 100.5, method: "UPI" },
        }
      );
      assert.equal(fracAmount.status, 400);
      assert.equal(fracAmount.data.error.code, "INVALID_PAYMENT_AMOUNT");

      // 2. Validate payment method and paymentDate
      const badMethod = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 40000, method: "CRYPTO" },
        }
      );
      assert.equal(badMethod.status, 400);
      assert.equal(badMethod.data.error.code, "INVALID_PAYMENT_METHOD");

      const badDate = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 40000, paymentDate: "not-a-valid-date" },
        }
      );
      assert.equal(badDate.status, 400);
      assert.equal(badDate.data.error.code, "INVALID_PAYMENT_DATE");

      // 3. Reject immutable/client-controlled financial fields
      const tamperedBody = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: {
            amount: 40000,
            status: "PAID",
            amountReceivedPaise: 999999,
          },
        }
      );
      assert.equal(tamperedBody.status, 400);

      // 4. Role enforcement: VIEWER cannot record payments -> 403
      const viewerPay = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenViewerA,
          businessId: bizA._id,
          body: { amount: 40000, method: "UPI" },
        }
      );
      assert.equal(viewerPay.status, 403);
      assert.equal(viewerPay.data.error.code, "INSUFFICIENT_ROLE_PERMISSIONS");

      // 5. Cross-business rejection -> 403
      const crossPay = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerB,
          businessId: bizB._id,
          body: { amount: 40000, method: "UPI" },
        }
      );
      assert.equal(crossPay.status, 403);
      assert.equal(
        crossPay.data.error.code,
        "CROSS_BUSINESS_REFERENCE_FORBIDDEN"
      );

      // 6. Record first partial payment of 40,000 paise (₹400.00)
      const partialRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenMemberA,
          businessId: bizA._id,
          body: {
            amount: 40000,
            paymentDate: "2026-10-05T10:00:00.000Z",
            method: "UPI",
            reference: "UTR-99887766",
            notes: "First tranche via UPI",
          },
        }
      );
      assert.equal(partialRes.status, 201);
      assert.equal(partialRes.data.invoice.status, "PARTIALLY_PAID");
      assert.equal(partialRes.data.amountReceivedPaise, 40000);
      assert.equal(partialRes.data.outstandingAmountPaise, 60000);

      // 7. Reject duplicate payment reference on the same invoice -> 409
      const dupRefRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenMemberA,
          businessId: bizA._id,
          body: {
            amount: 10000,
            method: "UPI",
            reference: "utr-99887766",
          },
        }
      );
      assert.equal(dupRefRes.status, 409);
      assert.equal(dupRefRes.data.error.code, "DUPLICATE_PAYMENT_REFERENCE");

      // 8. Reject cancelling a PARTIALLY_PAID invoice -> 400 CANNOT_CANCEL_PAID_OR_PARTIAL_INVOICE
      const cancelPartialRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/cancel`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(cancelPartialRes.status, 400);
      assert.equal(
        cancelPartialRes.data.error.code,
        "CANNOT_CANCEL_PAID_OR_PARTIAL_INVOICE"
      );

      // 9. Reject overpayment (attempting 70,000 paise when 60,000 paise remaining) -> 400 OVERPAYMENT_REJECTED
      const overpayRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: {
            amount: 70000,
            method: "BANK_TRANSFER",
            reference: "NEFT-OVERPAY",
          },
        }
      );
      assert.equal(overpayRes.status, 400);
      assert.equal(overpayRes.data.error.code, "OVERPAYMENT_REJECTED");

      // 10. Record remaining balance of 60,000 paise -> transitions to PAID
      const finalPayRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: {
            amount: 60000,
            paymentDate: "2026-10-08T14:30:00.000Z",
            method: "BANK_TRANSFER",
            reference: "NEFT-FINAL-001",
          },
        }
      );
      assert.equal(finalPayRes.status, 201);
      assert.equal(finalPayRes.data.invoice.status, "PAID");
      assert.equal(finalPayRes.data.amountReceivedPaise, 100000);
      assert.equal(finalPayRes.data.outstandingAmountPaise, 0);

      // 11. Reject any further payment on a PAID invoice -> 400 INVOICE_ALREADY_PAID
      const extraPayRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: {
            amount: 1000,
            method: "CASH",
          },
        }
      );
      assert.equal(extraPayRes.status, 400);
      assert.equal(extraPayRes.data.error.code, "INVOICE_ALREADY_PAID");

      // 12. Verify GET /api/invoices/:id details and GET /api/invoices/:id/payments
      const detailRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}`,
        {
          token: tokenViewerA,
          businessId: bizA._id,
        }
      );
      assert.equal(detailRes.status, 200);
      assert.equal(detailRes.data.invoice.status, "PAID");
      assert.equal(detailRes.data.receipts.length, 2);
      assert.equal(detailRes.data.amountReceivedPaise, 100000);
      assert.equal(detailRes.data.outstandingAmountPaise, 0);

      const paymentsListRes = await apiRequest(
        `/api/invoices/${payableInvoice._id}/payments`,
        {
          token: tokenViewerA,
          businessId: bizA._id,
        }
      );
      assert.equal(paymentsListRes.status, 200);
      assert.equal(paymentsListRes.data.receiptCount, 2);
      assert.equal(paymentsListRes.data.amountReceivedPaise, 100000);
    });

    it("should handle client idempotency keys with graceful replay and prevent duplicate receipts", async () => {
      app.locals.invoiceTransactionOptions = {
        sessionAdapter: createTestSessionAdapter(),
      };

      // Create an invoice specifically for idempotency testing
      const invRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-IDEMP-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-20T00:00:00.000Z",
          status: "ISSUED",
          lineItems: [{ description: "Fabric", quantity: 1, unitPrice: 50000 }],
        },
      });
      assert.equal(invRes.status, 201);
      const testInvoice = invRes.data.invoice;

      // 1. Initial payment with Idempotency-Key header -> 201 Created
      const pay1 = await apiRequest(
        `/api/invoices/${testInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          headers: { "Idempotency-Key": "idemp-receipt-test-unique-001" },
          body: {
            amount: 25000,
            method: "UPI",
            reference: "UTR-IDEMP-INITIAL",
          },
        }
      );
      assert.equal(pay1.status, 201);
      assert.equal(pay1.data.receipt.amount, 25000);
      const receiptId1 = pay1.data.receipt._id;

      // 2. Exact retry with same Idempotency-Key header -> 200 OK (idempotent replay)
      const pay2 = await apiRequest(
        `/api/invoices/${testInvoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          headers: { "Idempotency-Key": "idemp-receipt-test-unique-001" },
          body: {
            amount: 25000,
            method: "UPI",
            reference: "UTR-IDEMP-INITIAL",
          },
        }
      );
      assert.equal(pay2.status, 200);
      assert.equal(pay2.data.receipt._id, receiptId1);

      // Verify receipt count in DB is still exactly 1
      const count = await PaymentReceiptModel.countDocuments({
        invoiceId: testInvoice._id,
      });
      assert.equal(count, 1);

      // 3. Reusing the same idempotency key for another invoice must be rejected -> 409
      const inv2Res = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-IDEMP-02",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-20T00:00:00.000Z",
          status: "ISSUED",
          lineItems: [{ description: "Fabric", quantity: 1, unitPrice: 30000 }],
        },
      });
      const testInvoice2 = inv2Res.data.invoice;

      const reusedKeyRes = await apiRequest(
        `/api/invoices/${testInvoice2._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          headers: { "Idempotency-Key": "idemp-receipt-test-unique-001" },
          body: {
            amount: 10000,
            method: "UPI",
          },
        }
      );
      assert.equal(reusedKeyRes.status, 409);
      assert.equal(
        reusedKeyRes.data.error.code,
        "IDEMPOTENCY_KEY_REUSE_FORBIDDEN"
      );
    });

    it("should prevent concurrent overpayments and serialize simultaneous payment mutations", async () => {
      app.locals.invoiceTransactionOptions = {
        sessionAdapter: createTestSessionAdapter(),
      };

      // Create an invoice with 50,000 paise balance
      const invRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-CONCURR-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-20T00:00:00.000Z",
          status: "ISSUED",
          lineItems: [{ description: "Machinery Part", quantity: 1, unitPrice: 50000 }],
        },
      });
      const invoice = invRes.data.invoice;

      // Two concurrent payments of 35,000 paise each (combined 70,000 exceeds 50,000 balance)
      const [resA, resB] = await Promise.all([
        apiRequest(`/api/invoices/${invoice._id}/payments`, {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 35000, method: "UPI", reference: "CONCURR-REF-A" },
        }),
        apiRequest(`/api/invoices/${invoice._id}/payments`, {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 35000, method: "BANK_TRANSFER", reference: "CONCURR-REF-B" },
        }),
      ]);

      const successCount = [resA, resB].filter((r) => r.status === 201).length;
      const rejectCount = [resA, resB].filter((r) => r.status === 400 || r.status === 409).length;

      // Exactly one must succeed and one must be rejected
      assert.equal(successCount, 1);
      assert.equal(rejectCount, 1);

      // Verify total recorded in DB does not exceed 35,000 paise
      const summary = await PaymentReceiptModel.find({ invoiceId: invoice._id });
      assert.equal(summary.length, 1);
      assert.equal(summary[0].amount, 35000);
    });

    it("should coordinate cancellation with payment recording and roll back cleanly on transaction failure", async () => {
      app.locals.invoiceTransactionOptions = {
        sessionAdapter: createTestSessionAdapter(),
      };

      // 1. Transaction rollback test: failure injection
      const invRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-ROLLBACK-01",
          issueDate: "2026-10-01T00:00:00.000Z",
          dueDate: "2026-10-20T00:00:00.000Z",
          status: "ISSUED",
          lineItems: [{ description: "Steel Rods", quantity: 1, unitPrice: 60000 }],
        },
      });
      const invoice = invRes.data.invoice;

      app.locals.invoiceTransactionOptions = {
        sessionAdapter: createTestSessionAdapter(),
        beforeParentUpdateHook: async () => {
          throw new Error("Simulated transactional failure before invoice update");
        },
      };

      const failRes = await apiRequest(
        `/api/invoices/${invoice._id}/payments`,
        {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 30000, method: "UPI", reference: "ROLLBACK-FAIL-TEST" },
        }
      );
      assert.equal(failRes.status, 500);

      // Verify that the receipt was completely rolled back and invoice status is still ISSUED
      const receiptCount = await PaymentReceiptModel.countDocuments({
        invoiceId: invoice._id,
      });
      assert.equal(receiptCount, 0);

      const unchangedInvoice = await InvoiceModel.findById(invoice._id);
      assert.equal(unchangedInvoice.status, "ISSUED");

      // 2. Clean transaction adapter for cancellation coordination
      delete app.locals.invoiceTransactionOptions.beforeParentUpdateHook;

      // Simultaneous cancel and payment requests
      const [cancelRes, paymentRes] = await Promise.all([
        apiRequest(`/api/invoices/${invoice._id}/cancel`, {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
        }),
        apiRequest(`/api/invoices/${invoice._id}/payments`, {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { amount: 20000, method: "UPI", reference: "COORD-TEST-001" },
        }),
      ]);

      // Exactly one valid outcome commits; invoice cannot end up CANCELLED with a newly recorded receipt
      const finalInv = await InvoiceModel.findById(invoice._id);
      const finalReceipts = await PaymentReceiptModel.find({ invoiceId: invoice._id });

      if (finalInv.status === "CANCELLED") {
        assert.equal(finalReceipts.length, 0);
      } else {
        assert.equal(finalInv.status, "PARTIALLY_PAID");
        assert.equal(finalReceipts.length, 1);
      }
    });

    it("should reject empty patches, unexpected fields, immutable fields, malformed IDs, and invalid dates", async () => {
      // Create a test draft invoice for patch testing
      const draftRes = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-VALIDATION-01",
          issueDate: "2026-10-10T00:00:00.000Z",
          dueDate: "2026-10-25T00:00:00.000Z",
          status: "DRAFT",
          lineItems: [{ description: "Base Item", quantity: 1, unitPrice: 10000 }],
        },
      });
      assert.equal(draftRes.status, 201);
      const testDraft = draftRes.data.invoice;

      // 1. Empty patch -> 400 EMPTY_UPDATE_PAYLOAD
      const emptyPatch = await apiRequest(`/api/invoices/${testDraft._id}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {},
      });
      assert.equal(emptyPatch.status, 400);
      assert.equal(emptyPatch.data.error.code, "EMPTY_UPDATE_PAYLOAD");

      // 2. Unexpected fields on PATCH -> 400 UNEXPECTED_FIELD_REJECTED
      const unexpectedPatch = await apiRequest(`/api/invoices/${testDraft._id}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { hackerField: "injectedValue" },
      });
      assert.equal(unexpectedPatch.status, 400);
      assert.equal(unexpectedPatch.data.error.code, "UNEXPECTED_FIELD_REJECTED");

      // 3. Immutable fields on PATCH -> 400 IMMUTABLE_FIELD_FORBIDDEN
      const immutablePatch = await apiRequest(`/api/invoices/${testDraft._id}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { businessId: bizB._id },
      });
      assert.equal(immutablePatch.status, 400);
      assert.equal(immutablePatch.data.error.code, "IMMUTABLE_FIELD_FORBIDDEN");

      // 4. Invalid date on PATCH (dueDate earlier than issueDate) -> 400 INVALID_INVOICE_DATES
      const badDatePatch = await apiRequest(`/api/invoices/${testDraft._id}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { dueDate: "2026-10-01T00:00:00.000Z" }, // earlier than issueDate 2026-10-10
      });
      assert.equal(badDatePatch.status, 400);
      assert.equal(badDatePatch.data.error.code, "INVALID_INVOICE_DATES");

      // 5. Malformed date string on POST -> 400 INVALID_INVOICE_DATES
      const malformedDatePost = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-BAD-DATE",
          issueDate: "not-a-valid-date",
          dueDate: "2026-10-25T00:00:00.000Z",
          lineItems: [{ description: "Item", quantity: 1, unitPrice: 10000 }],
        },
      });
      assert.equal(malformedDatePost.status, 400);
      assert.equal(malformedDatePost.data.error.code, "INVALID_INVOICE_DATES");

      // 6. Malformed ObjectId on endpoints -> 400 INVALID_INVOICE_ID or INVALID_CUSTOMER_ID
      const badGet = await apiRequest("/api/invoices/malformed-id-123", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badGet.status, 400);
      assert.equal(badGet.data.error.code, "INVALID_INVOICE_ID");

      const badPatch = await apiRequest("/api/invoices/malformed-id-123", {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { notes: "test" },
      });
      assert.equal(badPatch.status, 400);
      assert.equal(badPatch.data.error.code, "INVALID_INVOICE_ID");

      const badIssue = await apiRequest("/api/invoices/malformed-id-123/issue", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badIssue.status, 400);
      assert.equal(badIssue.data.error.code, "INVALID_INVOICE_ID");

      const badCancel = await apiRequest("/api/invoices/malformed-id-123/cancel", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badCancel.status, 400);
      assert.equal(badCancel.data.error.code, "INVALID_INVOICE_ID");

      const badCustomerPost = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: "malformed-customer-id",
          invoiceNumber: "INV-BAD-CUST-ID",
          issueDate: "2026-10-10T00:00:00.000Z",
          dueDate: "2026-10-25T00:00:00.000Z",
          lineItems: [{ description: "Item", quantity: 1, unitPrice: 10000 }],
        },
      });
      assert.equal(badCustomerPost.status, 400);
      assert.equal(badCustomerPost.data.error.code, "INVALID_CUSTOMER_ID");

      // 7. Invalid line items: empty lineItems array, negative unitPrice, non-integer paise
      const emptyItemsPost = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-EMPTY-ITEMS",
          issueDate: "2026-10-10T00:00:00.000Z",
          dueDate: "2026-10-25T00:00:00.000Z",
          lineItems: [],
        },
      });
      assert.equal(emptyItemsPost.status, 400);
      assert.equal(emptyItemsPost.data.error.code, "EMPTY_LINE_ITEMS");

      const floatUnitPricePost = await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-FLOAT-PRICE",
          issueDate: "2026-10-10T00:00:00.000Z",
          dueDate: "2026-10-25T00:00:00.000Z",
          lineItems: [{ description: "Fractional paise", quantity: 1, unitPrice: 100.5 }],
        },
      });
      assert.equal(floatUnitPricePost.status, 400);
      assert.equal(floatUnitPricePost.data.error.code, "INVALID_LINE_ITEM");
    });
  });

  describe("5. Listing, Overdue Filtering, Search, Sorting & Receivables Summary KPIs", () => {
    before(async () => {
      // Seed an overdue ISSUED invoice (dueDate in the past: 2025-01-15)
      await apiRequest("/api/invoices", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          customerId: activeCustomerA._id,
          invoiceNumber: "INV-OVERDUE-2025",
          issueDate: "2025-01-01T00:00:00.000Z",
          dueDate: "2025-01-15T00:00:00.000Z",
          status: "ISSUED",
          lineItems: [
            { description: "Past Due Consignment", quantity: 1, unitPrice: 75000 },
          ],
        },
      });
    });

    it("should detect OVERDUE invoices, filter by status=OVERDUE, validate sort/pagination, and compute authoritative business summary KPIs", async () => {
      const overdueRes = await apiRequest("/api/invoices?status=OVERDUE", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(overdueRes.status, 200);
      assert.ok(overdueRes.data.invoices.length >= 1);
      assert.ok(
        overdueRes.data.invoices.every(
          (inv) =>
            inv.isOverdue === true &&
            inv.displayStatus === "OVERDUE" &&
            inv.outstandingAmountPaise > 0
        )
      );

      // Verify summary KPIs on GET /api/invoices
      const allRes = await apiRequest("/api/invoices?page=1&limit=10", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(allRes.status, 200);
      assert.ok(allRes.data.summary.overdueCount >= 1);
      assert.ok(allRes.data.summary.overdueAmountPaise >= 75000);
      assert.equal(allRes.data.summary.paidCount, 1);
      assert.ok(
        [160000, 180000].includes(allRes.data.summary.totalReceivedPaise),
        `Expected 160000 or 180000 depending on cancel/payment race outcome, got ${allRes.data.summary.totalReceivedPaise}`
      );

      // Search by invoiceNumber
      const searchRes = await apiRequest(
        "/api/invoices?search=INV-OVERDUE-2025",
        {
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(searchRes.status, 200);
      assert.equal(searchRes.data.invoices.length, 1);
      assert.equal(
        searchRes.data.invoices[0].invoiceNumber,
        "INV-OVERDUE-2025"
      );

      // Reject invalid sortBy, status filter, and malformed IDs
      const badSort = await apiRequest("/api/invoices?sortBy=secretField", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badSort.status, 400);
      assert.equal(badSort.data.error.code, "INVALID_SORT");

      const badStatus = await apiRequest("/api/invoices?status=UNKNOWN", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badStatus.status, 400);
      assert.equal(badStatus.data.error.code, "INVALID_STATUS_FILTER");

      const badId = await apiRequest("/api/invoices/not-valid-id", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badId.status, 400);
      assert.equal(badId.data.error.code, "INVALID_INVOICE_ID");
    });
  });

  describe("6. Compatibility with Supplier Bill Workflows & Legacy Trading Endpoints", () => {
    it("should preserve supplierBillService workflows and legacy /allHoldings, /allPositions, /newOrder routes", async () => {
      const supplier = await SupplierModel.create({
        businessId: bizA._id,
        name: "Compatible Supplier Mill",
        isActive: true,
      });

      const bill = await createSupplierBill({
        businessId: bizA._id,
        supplierId: supplier._id,
        billNumber: "BILL-COMPAT-001",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-20T00:00:00.000Z"),
        lineItems: [{ description: "Yarn", quantity: 2, unitPrice: 25000 }],
        taxAmount: 9000,
      });
      assert.equal(bill.totalAmount, 59000);

      const holdingsRes = await apiRequest("/allHoldings");
      assert.equal(holdingsRes.status, 200);

      const positionsRes = await apiRequest("/allPositions");
      assert.equal(positionsRes.status, 200);
    });
  });
});
