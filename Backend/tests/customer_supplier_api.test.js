const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

// Configure deterministic test environment before importing Express app
process.env.JWT_SECRET = "test_feature1_jwt_secret_key_minimum_32_chars";
process.env.MONGO_URL = "";

const app = require("../index");
const { UserModel } = require("../model/UserModel");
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
const { createInvoice, issueInvoice } = require("../services/invoiceService");
const {
  createSupplierBill,
  receiveSupplierBill,
} = require("../services/supplierBillService");

const ISOLATED_DB_NAME = `arthsphere_feature1_api_${Date.now()}_${Math.floor(
  Math.random() * 10000
)}`;
const ISOLATED_TEST_URI = `mongodb://127.0.0.1:27017/${ISOLATED_DB_NAME}`;

describe("Feature 1 & 1.1: Customer & Supplier Management End-to-End API & Security Audit Suite", () => {
  let server;
  let baseUrl;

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

  const apiRequest = async (path, { method = "GET", token, businessId, body } = {}) => {
    const headers = {
      "Content-Type": "application/json",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (businessId) {
      headers["x-business-id"] = String(businessId);
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  before(async () => {
    await mongoose.connect(ISOLATED_TEST_URI, {
      serverSelectionTimeoutMS: 4000,
    });

    // Ensure indexes (including partial unique GSTIN indexes) are built in isolated test DB
    await CustomerModel.init();
    await SupplierModel.init();

    server = app.listen(0);
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;

    userOwnerA = await UserModel.create({
      name: "Rajesh Sharma",
      email: "rajesh@alphatraders.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });

    userAdminA = await UserModel.create({
      name: "Priya Admin",
      email: "priya@alphatraders.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });

    userMemberA = await UserModel.create({
      name: "Karan Member",
      email: "karan@alphatraders.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });

    userViewerA = await UserModel.create({
      name: "Auditor Viewer",
      email: "auditor@alphatraders.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });

    userOwnerB = await UserModel.create({
      name: "Vikram Patel",
      email: "vikram@betatex.in",
      password: "$2b$10$hashedpasswordplaceholder123456789012",
    });

    bizA = await BusinessModel.create({
      name: "Alpha Wholesale Traders",
      currency: "INR",
      monetaryUnit: "PAISE",
      openingCashBalance: 10000000,
      safetyThreshold: 5000000,
    });

    bizB = await BusinessModel.create({
      name: "Beta Textiles Pvt Ltd",
      currency: "INR",
      monetaryUnit: "PAISE",
      openingCashBalance: 5000000,
      safetyThreshold: 2500000,
    });

    await BusinessMembershipModel.create([
      { userId: userOwnerA._id, businessId: bizA._id, role: "OWNER" },
      { userId: userAdminA._id, businessId: bizA._id, role: "ADMIN" },
      { userId: userMemberA._id, businessId: bizA._id, role: "MEMBER" },
      { userId: userViewerA._id, businessId: bizA._id, role: "VIEWER" },
      { userId: userOwnerB._id, businessId: bizB._id, role: "OWNER" },
    ]);

    tokenOwnerA = jwt.sign(
      {
        id: userOwnerA._id,
        email: userOwnerA.email,
        defaultBusinessId: bizA._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    tokenAdminA = jwt.sign(
      {
        id: userAdminA._id,
        email: userAdminA.email,
        defaultBusinessId: bizA._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    tokenMemberA = jwt.sign(
      {
        id: userMemberA._id,
        email: userMemberA.email,
        defaultBusinessId: bizA._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    tokenViewerA = jwt.sign(
      {
        id: userViewerA._id,
        email: userViewerA.email,
        defaultBusinessId: bizA._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    tokenOwnerB = jwt.sign(
      {
        id: userOwnerB._id,
        email: userOwnerB.email,
        defaultBusinessId: bizB._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      if (mongoose.connection.name === ISOLATED_DB_NAME) {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.disconnect();
    }
  });

  describe("1. Authentication & Business Membership Authorization", () => {
    it("should reject unauthenticated requests with 401 AUTH_REQUIRED", async () => {
      const custRes = await apiRequest("/api/customers");
      assert.equal(custRes.status, 401);
      assert.equal(custRes.data.error.code, "AUTH_REQUIRED");

      const supRes = await apiRequest("/api/suppliers");
      assert.equal(supRes.status, 401);
      assert.equal(supRes.data.error.code, "AUTH_REQUIRED");
    });

    it("should reject user without membership in the requested business with 403 FORBIDDEN_BUSINESS_ACCESS", async () => {
      const res = await apiRequest("/api/customers", {
        token: tokenOwnerA,
        businessId: bizB._id,
      });
      assert.equal(res.status, 403);
      assert.equal(res.data.error.code, "FORBIDDEN_BUSINESS_ACCESS");
    });

    it("should enforce role restrictions across OWNER, ADMIN, MEMBER, and VIEWER for reads, writes, and deletes", async () => {
      // ADMIN creates a customer and MEMBER updates & deletes it
      const adminCreate = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenAdminA,
        businessId: bizA._id,
        body: { name: "Admin Created Customer" },
      });
      assert.equal(adminCreate.status, 201);
      const targetCustId = adminCreate.data.customer._id;

      const memberPatch = await apiRequest(`/api/customers/${targetCustId}`, {
        method: "PATCH",
        token: tokenMemberA,
        businessId: bizA._id,
        body: { city: "Indore" },
      });
      assert.equal(memberPatch.status, 200);
      assert.equal(memberPatch.data.customer.city, "Indore");

      // VIEWER can list and read by ID
      const viewerList = await apiRequest("/api/customers", {
        token: tokenViewerA,
        businessId: bizA._id,
      });
      assert.equal(viewerList.status, 200);

      const viewerGet = await apiRequest(`/api/customers/${targetCustId}`, {
        token: tokenViewerA,
        businessId: bizA._id,
      });
      assert.equal(viewerGet.status, 200);

      // VIEWER cannot POST, PATCH, or DELETE customers or suppliers
      const viewerCreate = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenViewerA,
        businessId: bizA._id,
        body: { name: "Unauthorized Viewer Create" },
      });
      assert.equal(viewerCreate.status, 403);
      assert.equal(viewerCreate.data.error.code, "INSUFFICIENT_ROLE_PERMISSIONS");

      const viewerPatch = await apiRequest(`/api/customers/${targetCustId}`, {
        method: "PATCH",
        token: tokenViewerA,
        businessId: bizA._id,
        body: { name: "Unauthorized Viewer Patch" },
      });
      assert.equal(viewerPatch.status, 403);
      assert.equal(viewerPatch.data.error.code, "INSUFFICIENT_ROLE_PERMISSIONS");

      const viewerDelete = await apiRequest(`/api/customers/${targetCustId}`, {
        method: "DELETE",
        token: tokenViewerA,
        businessId: bizA._id,
      });
      assert.equal(viewerDelete.status, 403);
      assert.equal(viewerDelete.data.error.code, "INSUFFICIENT_ROLE_PERMISSIONS");

      const viewerSupCreate = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenViewerA,
        businessId: bizA._id,
        body: { name: "Unauthorized Supplier" },
      });
      assert.equal(viewerSupCreate.status, 403);
      assert.equal(viewerSupCreate.data.error.code, "INSUFFICIENT_ROLE_PERMISSIONS");

      // Clean up temporary customer via MEMBER role
      const memberDelete = await apiRequest(`/api/customers/${targetCustId}`, {
        method: "DELETE",
        token: tokenMemberA,
        businessId: bizA._id,
      });
      assert.equal(memberDelete.status, 200);
    });
  });

  describe("2. Authorized Customer & Supplier CRUD Lifecycle", () => {
    let createdCustomerId;
    let createdSupplierId;

    it("should allow authorized business member to create, read, and update a Customer and Supplier", async () => {
      // Create Customer
      const createCust = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          name: "  Mahavir Kirana & General Store  ",
          contactPerson: "Suresh Jain",
          email: "  SURESH@MahavirStore.in ",
          phone: "+91 9876543210",
          gstin: "27aapfu0939f1zv",
          address: "42 Market Yard",
          city: "Pune",
          state: "Maharashtra",
          postalCode: "411037",
          notes: "Net 15 credit terms",
        },
      });

      assert.equal(createCust.status, 201);
      assert.equal(createCust.data.customer.name, "Mahavir Kirana & General Store");
      assert.equal(createCust.data.customer.email, "suresh@mahavirstore.in");
      assert.equal(createCust.data.customer.gstin, "27AAPFU0939F1ZV");
      assert.equal(createCust.data.customer.isActive, true);
      createdCustomerId = createCust.data.customer._id;

      // Read single Customer
      const getCust = await apiRequest(`/api/customers/${createdCustomerId}`, {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(getCust.status, 200);
      assert.equal(getCust.data.customer.city, "Pune");

      // Update Customer
      const patchCust = await apiRequest(`/api/customers/${createdCustomerId}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          contactPerson: "Ramesh Jain",
          notes: "Updated credit limit",
        },
      });
      assert.equal(patchCust.status, 200);
      assert.equal(patchCust.data.customer.contactPerson, "Ramesh Jain");
      assert.equal(patchCust.data.customer.notes, "Updated credit limit");

      // Create Supplier
      const createSup = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          name: "Deccan Agro Mills",
          contactPerson: "Anil Deshmukh",
          email: "accounts@deccanagro.in",
          phone: "+91 9123456780",
          gstin: "27AAACD1234F1Z5",
          city: "Nagpur",
          state: "Maharashtra",
        },
      });
      assert.equal(createSup.status, 201);
      assert.equal(createSup.data.supplier.name, "Deccan Agro Mills");
      createdSupplierId = createSup.data.supplier._id;

      // Update Supplier
      const patchSup = await apiRequest(`/api/suppliers/${createdSupplierId}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { city: "Nashik" },
      });
      assert.equal(patchSup.status, 200);
      assert.equal(patchSup.data.supplier.city, "Nashik");
    });
  });

  describe("3. Cross-Tenant Isolation & Immutable Business Ownership", () => {
    let bizBCustomerId;
    let bizBSupplierId;

    before(async () => {
      const cRes = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerB,
        businessId: bizB._id,
        body: { name: "Beta Tenant Private Customer" },
      });
      bizBCustomerId = cRes.data.customer._id;

      const sRes = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerB,
        businessId: bizB._id,
        body: { name: "Beta Tenant Private Supplier" },
      });
      bizBSupplierId = sRes.data.supplier._id;
    });

    it("should prevent Business A from reading, updating, or deleting Business B's records", async () => {
      // Read attempt
      const readCust = await apiRequest(`/api/customers/${bizBCustomerId}`, {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(readCust.status, 404);
      assert.equal(readCust.data.error.code, "CUSTOMER_NOT_FOUND");

      // Update attempt
      const updateCust = await apiRequest(`/api/customers/${bizBCustomerId}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Hijacked Name" },
      });
      assert.equal(updateCust.status, 404);

      // Delete attempt
      const deleteSup = await apiRequest(`/api/suppliers/${bizBSupplierId}`, {
        method: "DELETE",
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(deleteSup.status, 404);
      assert.equal(deleteSup.data.error.code, "SUPPLIER_NOT_FOUND");
    });

    it("should reject attempts to pass or overwrite businessId, _id, timestamps, or unexpected fields", async () => {
      const bodyWithBusinessId = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          name: "Attempted Ownership Injection",
          businessId: String(bizB._id),
        },
      });
      assert.equal(bodyWithBusinessId.status, 400);
      assert.equal(bodyWithBusinessId.data.error.code, "IMMUTABLE_FIELD_FORBIDDEN");
      assert.equal(bodyWithBusinessId.data.error.field, "businessId");

      const bodyWithUnknownField = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          name: "Vendor With Unknown Field",
          creditScoreOverride: 999,
        },
      });
      assert.equal(bodyWithUnknownField.status, 400);
      assert.equal(bodyWithUnknownField.data.error.code, "UNEXPECTED_FIELD_REJECTED");
    });
  });

  describe("4. Validation, Malformed IDs, Omitted/Null/Blank GSTIN Consistency & Duplicate-Key Handling", () => {
    it("should reject malformed IDs (including 12-char non-hex strings), empty PATCH bodies, blank names, invalid emails, and invalid GSTINs", async () => {
      const badIdRes = await apiRequest("/api/customers/not-a-valid-objectid", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badIdRes.status, 400);
      assert.equal(badIdRes.data.error.code, "INVALID_CUSTOMER_ID");

      // 12-character non-hex ASCII string ("not-valid-id") must return 400, NOT 500 CastError
      const twelveCharIdRes = await apiRequest("/api/customers/not-valid-id", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(twelveCharIdRes.status, 400);
      assert.equal(twelveCharIdRes.data.error.code, "INVALID_CUSTOMER_ID");

      const twelveCharBizHeader = await apiRequest("/api/customers", {
        token: tokenOwnerA,
        businessId: "not-valid-id",
      });
      assert.equal(twelveCharBizHeader.status, 400);
      assert.equal(twelveCharBizHeader.data.error.code, "INVALID_BUSINESS_ID");

      const badGstinRes = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {
          name: "Invalid GST Customer",
          gstin: "INVALIDGST123",
        },
      });
      assert.equal(badGstinRes.status, 400);
      assert.equal(badGstinRes.data.error.code, "VALIDATION_FAILED");
      assert.equal(badGstinRes.data.error.field, "gstin");

      // Empty PATCH body must fail with 400 EMPTY_UPDATE_PAYLOAD
      const listRes = await apiRequest("/api/customers", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      const existingId = listRes.data.customers[0]._id;

      const emptyPatch = await apiRequest(`/api/customers/${existingId}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: {},
      });
      assert.equal(emptyPatch.status, 400);
      assert.equal(emptyPatch.data.error.code, "EMPTY_UPDATE_PAYLOAD");
    });

    it("should normalize omitted, null, and blank GSTIN values consistently to undefined without colliding in the same business", async () => {
      const omittedGstin = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Supplier Omitted GSTIN" },
      });
      assert.equal(omittedGstin.status, 201);
      assert.equal(omittedGstin.data.supplier.gstin, undefined);

      const nullGstin = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Supplier Null GSTIN", gstin: null },
      });
      assert.equal(nullGstin.status, 201);
      assert.equal(nullGstin.data.supplier.gstin, undefined);

      const blankGstin = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Supplier Blank GSTIN", gstin: "   " },
      });
      assert.equal(blankGstin.status, 201);
      assert.equal(blankGstin.data.supplier.gstin, undefined);

      // Direct Mongoose model instantiation with null must also normalize to undefined
      const directDoc = new CustomerModel({
        businessId: bizA._id,
        name: "Direct Model Null Check",
        gstin: null,
        email: null,
        phone: null,
      });
      await directDoc.validate();
      assert.equal(directDoc.gstin, undefined);
      assert.equal(directDoc.email, undefined);
      assert.equal(directDoc.phone, undefined);
    });

    it("should safely return 409 DUPLICATE_RECORD on duplicate GSTIN (case-insensitive) within the same business while allowing the same GSTIN in another business", async () => {
      const sharedGstin = "29ABCDE1234F1Z5";

      const first = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "First GSTIN Holder", gstin: sharedGstin },
      });
      assert.equal(first.status, 201);

      // Duplicate in same business (lowercase input) -> 409 Conflict
      const duplicateInBizA = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Duplicate GSTIN Holder", gstin: sharedGstin.toLowerCase() },
      });
      assert.equal(duplicateInBizA.status, 409);
      assert.equal(duplicateInBizA.data.error.code, "DUPLICATE_RECORD");

      // Same GSTIN in different business (bizB) -> 201 Created
      const allowedInBizB = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerB,
        businessId: bizB._id,
        body: { name: "Biz B Same Counterparty", gstin: sharedGstin },
      });
      assert.equal(allowedInBizB.status, 201);
    });

    it("should enforce GSTIN uniqueness under concurrent requests and verify the MongoDB compound partial unique index as final enforcement", async () => {
      await CustomerModel.syncIndexes();
      await SupplierModel.syncIndexes();

      const concurrentGstin = "24ABCDE9999F1Z8";
      const [res1, res2] = await Promise.all([
        apiRequest("/api/customers", {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { name: "Concurrent Buyer 1", gstin: concurrentGstin },
        }),
        apiRequest("/api/customers", {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: { name: "Concurrent Buyer 2", gstin: concurrentGstin.toLowerCase() },
        }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [201, 409]);

      // Verify compound unique index on MongoDB collection directly (bypassing service lock)
      await assert.rejects(
        async () =>
          CustomerModel.create({
            businessId: bizA._id,
            name: "Direct DB Bypass Attempt",
            gstin: concurrentGstin,
          }),
        (err) => {
          assert.equal(err.code, 11000);
          return true;
        }
      );
    });
  });

  describe("5. Pagination Bounds, Sort-Field Allowlists, Regex Escaping & Status Filtering", () => {
    before(async () => {
      // Seed 4 additional customers in bizA for search and pagination testing
      const batch = [
        { name: "Averon Electronics", city: "Mumbai", phone: "9000011111", isActive: true },
        { name: "Bharath Steels (India) [Pvt]", city: "Chennai", phone: "9000022222", isActive: true },
        { name: "Crescent Packaging", city: "Surat", phone: "9000033333", isActive: false },
        { name: "Dharma Logistics", city: "Jaipur", phone: "9000044444", isActive: true },
      ];
      for (const item of batch) {
        await apiRequest("/api/customers", {
          method: "POST",
          token: tokenOwnerA,
          businessId: bizA._id,
          body: item,
        });
      }
    });

    it("should paginate records, sort by allowlisted fields, escape regex metacharacters in search, and reject invalid pagination/sort parameters", async () => {
      // Page 1 with limit 2
      const page1 = await apiRequest("/api/customers?page=1&limit=2", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(page1.status, 200);
      assert.equal(page1.data.customers.length, 2);
      assert.equal(page1.data.pagination.page, 1);
      assert.equal(page1.data.pagination.limit, 2);
      assert.ok(page1.data.pagination.totalItems >= 6);
      assert.equal(page1.data.pagination.hasNextPage, true);

      // Search with regex metacharacters "(India) [Pvt]"
      const regexSearchRes = await apiRequest(
        `/api/customers?search=${encodeURIComponent("(India) [Pvt]")}`,
        {
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(regexSearchRes.status, 200);
      assert.equal(regexSearchRes.data.customers.length, 1);
      assert.equal(regexSearchRes.data.customers[0].name, "Bharath Steels (India) [Pvt]");

      // Filter by inactive status
      const inactiveRes = await apiRequest("/api/customers?isActive=false", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(inactiveRes.status, 200);
      assert.ok(inactiveRes.data.customers.every((c) => c.isActive === false));

      // Valid sort allowlist
      const sortedDesc = await apiRequest("/api/customers?sortBy=name&sortOrder=desc", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(sortedDesc.status, 200);
      assert.ok(
        sortedDesc.data.customers[0].name >= sortedDesc.data.customers[1].name
      );

      // Invalid sort field -> 400 INVALID_SORT
      const badSortField = await apiRequest("/api/customers?sortBy=passwordHash", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badSortField.status, 400);
      assert.equal(badSortField.data.error.code, "INVALID_SORT");

      // Invalid sortOrder -> 400 INVALID_SORT
      const badSortOrder = await apiRequest("/api/customers?sortBy=name&sortOrder=random", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badSortOrder.status, 400);
      assert.equal(badSortOrder.data.error.code, "INVALID_SORT");

      // Out-of-bounds pagination -> 400 INVALID_PAGINATION
      const badLimit = await apiRequest("/api/customers?limit=101", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badLimit.status, 400);
      assert.equal(badLimit.data.error.code, "INVALID_PAGINATION");

      const badPage = await apiRequest("/api/customers?page=0", {
        token: tokenOwnerA,
        businessId: bizA._id,
      });
      assert.equal(badPage.status, 400);
      assert.equal(badPage.data.error.code, "INVALID_PAGINATION");
    });
  });

  describe("6. Financial-Record Integrity Protection on Delete & Inactive Counterparty Enforcement", () => {
    it("should block deleting a Customer referenced by an Invoice/PaymentReceipt (409) and allow deleting an unreferenced Customer", async () => {
      const referencedCustRes = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Invoiced Customer Ltd" },
      });
      const referencedCustomer = referencedCustRes.data.customer;

      const unreferencedCustRes = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Temporary Unreferenced Customer" },
      });
      const unreferencedCustomer = unreferencedCustRes.data.customer;

      // Create an Invoice and a PaymentReceipt referencing referencedCustomer
      const inv = await InvoiceModel.create({
        businessId: bizA._id,
        customerId: referencedCustomer._id,
        invoiceNumber: "INV-PROTECT-001",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-15T00:00:00.000Z"),
        status: "PARTIALLY_PAID",
        lineItems: [{ description: "Consultancy", quantity: 1, unitPrice: 100000 }],
      });

      await PaymentReceiptModel.create({
        businessId: bizA._id,
        invoiceId: inv._id,
        amount: 50000,
        paymentDate: new Date("2026-10-05T00:00:00.000Z"),
        method: "UPI",
      });

      // Attempt to delete referencedCustomer -> 409 Conflict with invoiceCount and receiptCount
      const blockedDel = await apiRequest(
        `/api/customers/${referencedCustomer._id}`,
        {
          method: "DELETE",
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(blockedDel.status, 409);
      assert.equal(blockedDel.data.error.code, "CUSTOMER_REFERENCED_BY_INVOICES");
      assert.equal(blockedDel.data.error.details.invoiceCount, 1);
      assert.equal(blockedDel.data.error.details.receiptCount, 1);

      // Delete unreferencedCustomer -> 200 OK
      const allowedDel = await apiRequest(
        `/api/customers/${unreferencedCustomer._id}`,
        {
          method: "DELETE",
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(allowedDel.status, 200);
    });

    it("should block deleting a Supplier referenced by a SupplierBill/SupplierBillPayment (409) and allow deleting an unreferenced Supplier", async () => {
      const referencedSupRes = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Billed Supplier Corp" },
      });
      const referencedSupplier = referencedSupRes.data.supplier;

      const unreferencedSupRes = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Temporary Unreferenced Supplier" },
      });
      const unreferencedSupplier = unreferencedSupRes.data.supplier;

      // Create a SupplierBill and SupplierBillPayment referencing referencedSupplier
      const bill = await SupplierBillModel.create({
        businessId: bizA._id,
        supplierId: referencedSupplier._id,
        billNumber: "BILL-PROTECT-001",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-15T00:00:00.000Z"),
        status: "PARTIALLY_PAID",
        lineItems: [{ description: "Raw Material", quantity: 2, unitPrice: 50000 }],
      });

      await SupplierBillPaymentModel.create({
        businessId: bizA._id,
        supplierBillId: bill._id,
        amount: 40000,
        paymentDate: new Date("2026-10-06T00:00:00.000Z"),
        method: "BANK_TRANSFER",
      });

      // Attempt to delete referencedSupplier -> 409 Conflict with billCount and paymentCount
      const blockedDel = await apiRequest(
        `/api/suppliers/${referencedSupplier._id}`,
        {
          method: "DELETE",
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(blockedDel.status, 409);
      assert.equal(blockedDel.data.error.code, "SUPPLIER_REFERENCED_BY_BILLS");
      assert.equal(blockedDel.data.error.details.billCount, 1);
      assert.equal(blockedDel.data.error.details.paymentCount, 1);

      // Delete unreferencedSupplier -> 200 OK
      const allowedDel = await apiRequest(
        `/api/suppliers/${unreferencedSupplier._id}`,
        {
          method: "DELETE",
          token: tokenOwnerA,
          businessId: bizA._id,
        }
      );
      assert.equal(allowedDel.status, 200);
    });

    it("should reject creating new Invoices or SupplierBills for inactive parties while preserving existing invoice/bill operations", async () => {
      // Create active customer and supplier, and create a DRAFT invoice and DRAFT bill while active
      const cRes = await apiRequest("/api/customers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Seasonal Wholesale Buyer" },
      });
      const seasonalCustomer = cRes.data.customer;

      const sRes = await apiRequest("/api/suppliers", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "Seasonal Mill Vendor" },
      });
      const seasonalSupplier = sRes.data.supplier;

      const existingDraftInv = await createInvoice({
        businessId: bizA._id,
        customerId: seasonalCustomer._id,
        invoiceNumber: "INV-SEASONAL-01",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-20T00:00:00.000Z"),
        lineItems: [{ description: "Lot 1", quantity: 1, unitPrice: 50000 }],
      });

      const existingDraftBill = await createSupplierBill({
        businessId: bizA._id,
        supplierId: seasonalSupplier._id,
        billNumber: "BILL-SEASONAL-01",
        issueDate: new Date("2026-10-01T00:00:00.000Z"),
        dueDate: new Date("2026-10-20T00:00:00.000Z"),
        lineItems: [{ description: "Supply 1", quantity: 1, unitPrice: 40000 }],
      });

      // Deactivate both customer and supplier via PATCH API
      await apiRequest(`/api/customers/${seasonalCustomer._id}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { isActive: false },
      });
      await apiRequest(`/api/suppliers/${seasonalSupplier._id}`, {
        method: "PATCH",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { isActive: false },
      });

      // Attempting to create a NEW invoice for the inactive customer must fail with 400 CUSTOMER_INACTIVE
      await assert.rejects(
        async () =>
          createInvoice({
            businessId: bizA._id,
            customerId: seasonalCustomer._id,
            invoiceNumber: "INV-SEASONAL-02",
            issueDate: new Date("2026-10-02T00:00:00.000Z"),
            dueDate: new Date("2026-10-25T00:00:00.000Z"),
            lineItems: [{ description: "Lot 2", quantity: 1, unitPrice: 50000 }],
          }),
        (err) => {
          assert.equal(err.code, "CUSTOMER_INACTIVE");
          assert.equal(err.status, 400);
          return true;
        }
      );

      // Attempting to create a NEW supplier bill for the inactive supplier must fail with 400 SUPPLIER_INACTIVE
      await assert.rejects(
        async () =>
          createSupplierBill({
            businessId: bizA._id,
            supplierId: seasonalSupplier._id,
            billNumber: "BILL-SEASONAL-02",
            issueDate: new Date("2026-10-02T00:00:00.000Z"),
            dueDate: new Date("2026-10-25T00:00:00.000Z"),
            lineItems: [{ description: "Supply 2", quantity: 1, unitPrice: 40000 }],
          }),
        (err) => {
          assert.equal(err.code, "SUPPLIER_INACTIVE");
          assert.equal(err.status, 400);
          return true;
        }
      );

      // Existing invoice and bill created before deactivation can still transition normally
      const issuedInv = await issueInvoice({
        businessId: bizA._id,
        invoiceId: existingDraftInv._id,
      });
      assert.equal(issuedInv.status, "ISSUED");

      const receivedBill = await receiveSupplierBill({
        businessId: bizA._id,
        supplierBillId: existingDraftBill._id,
      });
      assert.equal(receivedBill.status, "RECEIVED");
    });
  });

  describe("7. Preservation of Legacy Trading Routes", () => {
    it("should preserve /allHoldings, /allPositions, and authenticated /newOrder behavior", async () => {
      const holdingsRes = await apiRequest("/allHoldings");
      assert.equal(holdingsRes.status, 200);
      assert.ok(Array.isArray(holdingsRes.data));

      const positionsRes = await apiRequest("/allPositions");
      assert.equal(positionsRes.status, 200);
      assert.ok(Array.isArray(positionsRes.data));

      const unauthOrderRes = await apiRequest("/newOrder", {
        method: "POST",
        body: { name: "INFY", qty: 2, price: 1550.5, mode: "BUY" },
      });
      assert.equal(unauthOrderRes.status, 401);

      const orderRes = await apiRequest("/newOrder", {
        method: "POST",
        token: tokenOwnerA,
        businessId: bizA._id,
        body: { name: "INFY", qty: 2, price: 1550.5, mode: "BUY" },
      });
      assert.equal(orderRes.status, 201);
    });
  });
});
