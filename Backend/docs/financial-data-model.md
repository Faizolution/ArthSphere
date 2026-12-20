# ARTHSPHERE — Financial Data Model & Accounting Lifecycle Specification (Phase 2A)

## 1. Monetary Precision & Representation Strategy

All financial ledger entities introduced in Phase 2A (`Invoice`, `PaymentReceipt`, `SupplierBill`, `SupplierBillPayment`, and `OperatingExpense`) store monetary amounts as **exact 64-bit safe integers in minor currency units** (`Number.isSafeInteger`):

- **INR (Indian Rupee):** `1 INR = 100 Paise`. For example, `₹1,250.50` is stored as `125050` paise.
- **USD / EUR / GBP:** `1 major unit = 100 minor units (cents/pence)`.
- **Line Item Quantities:** Stored as positive finite numbers (`> 0`) supporting up to 4 decimal places (e.g., `2.5` kg or hours). Line-item totals (`amount`) are deterministically rounded to the nearest integer minor unit via `Math.round(quantity * unitPrice)`.
- **Server-Derived Totals:** `subtotal`, `taxAmount`, and `totalAmount` on `Invoice` and `SupplierBill` are derived and verified on the server (`totalAmount === subtotal + taxAmount`). Client-supplied totals that contradict line-item sums are rejected at validation time.
- **`BusinessSchema` Monetary Alignment & Legacy Conversion Boundary (Phase 2B):**
  - `BusinessSchema.openingCashBalance` and `BusinessSchema.safetyThreshold` are validated as exact safe integers in minor units (`PAISE`, where `₹50,000.00` default safety threshold is stored as `5000000` paise).
  - `BusinessSchema.monetaryUnit` explicitly records `"PAISE"` (default for all new businesses) or `"MAJOR_LEGACY"` (pre-Phase-2B records).
  - `resolveBusinessMonetaryAmounts(businessDoc)` in `Backend/utils/monetary.js` enforces an explicit conversion boundary: it refuses to silently reinterpret a `"MAJOR_LEGACY"` record as paise unless explicit conversion (`convertLegacyBusinessToPaise(businessDoc)` or `{ allowAutoConvertLegacy: true }`) is invoked.

---

## 2. Core Entities & Status Lifecycles

### A. `Customer` & `Supplier`
- Scoped strictly to a single `businessId`.
- `email` and `phone` are optional so small wholesalers and service businesses can onboard counterparties that lack formal digital contact details.
- Counterparty emails and names are **not** globally unique across the platform; two independent businesses may maintain records for the same customer or vendor.
- Soft-deactivation via `isActive: Boolean` (default `true`) preserves historical invoice/bill referential integrity.

### B. `Invoice` & `PaymentReceipt`
- **Invoice Status Lifecycle:**
  - `DRAFT`: Being prepared; not yet issued to customer.
  - `ISSUED`: Sent to customer; full `totalAmount` is outstanding.
  - `PARTIALLY_PAID`: At least one `PaymentReceipt` has been recorded (`0 < sum(receipts) < totalAmount`).
  - `PAID`: Fully settled (`sum(receipts) === totalAmount`).
  - `CANCELLED`: Voided; excluded from receivables.
- **Uniqueness:** Compound unique index on `{ businessId: 1, invoiceNumber: 1 }`.
- **No Mutable `amountPaid` Field:** `Invoice` does not store a freely editable `amountPaid` field. All payments received are recorded as immutable `PaymentReceipt` documents referencing `invoiceId`.

### C. `SupplierBill` & `SupplierBillPayment`
- **SupplierBill Status Lifecycle:**
  - `DRAFT`: Recorded internally prior to verification.
  - `RECEIVED`: Verified supplier obligation awaiting payment.
  - `PARTIALLY_PAID`: Partially settled via one or more `SupplierBillPayment` records (`0 < sum(payments) < totalAmount`).
  - `PAID`: Fully settled (`sum(payments) === totalAmount`).
  - `CANCELLED`: Voided supplier bill; excluded from active obligations.
- **Supplier Bill Number Uniqueness Policy:**
  - Compound unique index on `{ businessId: 1, supplierId: 1, billNumber: 1 }` with `partialFilterExpression: { billNumber: { $type: "string" } }`.
  - When a supplier provides a `billNumber`, duplicates for that same `(businessId, supplierId)` are prevented. When `billNumber` is omitted or blank, it normalizes to `undefined` so multiple unnumbered bills from the same supplier do not collide.

### D. `OperatingExpense`
- Represents direct non-bill operating overheads (`RENT`, `UTILITIES`, `PAYROLL`, `LOGISTICS`, `MARKETING`, `MAINTENANCE`, `TAXES_AND_FEES`, `OFFICE_SUPPLIES`, `PROFESSIONAL_SERVICES`, `INSURANCE`, `MISCELLANEOUS`).
- **OperatingExpense Status Lifecycle:**
  - `UNPAID`: Accrued or upcoming direct expense obligation (`paymentDate` must be omitted).
  - `PAID`: Settled cash outflow (`paymentDate` is required).
  - `CANCELLED`: Voided expense entry; excluded from obligations and cash outflows.

---

## 3. Explicit Accounting & Cash-Flow Lifecycle Rules

All Phase 2B+ services, ledger summaries, and Phase 3 forecasting engines must enforce these ten accounting invariants:

1. **Draft and cancelled invoices are excluded from issued receivables.** Only `ISSUED` and `PARTIALLY_PAID` invoices contribute to active accounts receivable.
2. **Outstanding invoice balance is derived from invoice total minus valid receipts.**
   $$\text{Outstanding Invoice Balance} = \text{Invoice.totalAmount} - \sum \text{PaymentReceipt.amount}$$
3. **Paid invoices are not counted as future receivables.** Once an invoice reaches `PAID` status (`outstanding === 0`), its remaining future cash inflow contribution is zero.
4. **Supplier-bill outstanding balance is derived from bill total minus valid payments.**
   $$\text{Outstanding Bill Balance} = \text{SupplierBill.totalAmount} - \sum \text{SupplierBillPayment.amount}$$
5. **Cancelled bills do not count as active obligations.** `DRAFT` and `CANCELLED` supplier bills are excluded from accounts payable.
6. **Receipts and payments are cash movements; do not double-count invoice/bill totals as additional cash movements.**
   - Issuing an `Invoice` or recording a `SupplierBill` creates a receivable or payable obligation—not an immediate cash movement.
   - Actual historical cash inflows occur strictly on `PaymentReceipt.paymentDate`, and supplier cash outflows occur strictly on `SupplierBillPayment.paymentDate`.
7. **Unpaid operating expenses are obligations, not historical cash outflows.** An `OperatingExpense` with `status: "UNPAID"` represents a pending cash commitment scheduled for `dueDate` (or `expenseDate` if `dueDate` is omitted).
8. **Paid operating expenses count as cash outflows once, on the payment date.** An `OperatingExpense` with `status: "PAID"` reduces cash once on `paymentDate`.
9. **Supplier bills and separate expenses must not represent the same underlying obligation.** Inventory or vendor invoices tracked as a `SupplierBill` (and settled via `SupplierBillPayment`) must never be duplicated as an `OperatingExpense`.
10. **Record lifecycle changes explicitly; do not silently delete financial history.** Voided documents transition to `CANCELLED` status rather than executing hard database deletes. Invoices or bills that already have recorded payments cannot be cancelled.

---

## 4. Multi-Tenant Business Ownership, Concurrency & Transaction Architecture (Phase 2B)

1. **Business Context & Membership Enforcement (`businessIntegrityService.js`):**
   - Every service operation requires a verified `businessId`.
   - `verifyBusinessAccess({ userId, businessId, allowedRoles })` validates membership via `BusinessMembershipModel`.
2. **Cross-Entity Reference Isolation:**
   - `verifyCustomerOwnership`: `Invoice.customerId` must belong to `Invoice.businessId`.
   - `verifyInvoiceOwnership`: `PaymentReceipt.invoiceId` must belong to `PaymentReceipt.businessId`.
   - `verifySupplierOwnership`: `SupplierBill.supplierId` must belong to `SupplierBill.businessId`.
   - `verifySupplierBillOwnership`: `SupplierBillPayment.supplierBillId` must belong to `SupplierBillPayment.businessId`.
   - Submitting another business's document ID is rejected with `403 CROSS_BUSINESS_REFERENCE_FORBIDDEN`.
3. **Concurrency & Multi-Document Transactions (`transactionManager.js`):**
   - Payment recording (`recordInvoicePayment`, `recordSupplierBillPayment`) executes under an in-process per-document FIFO lock (`withDocumentLock`), a multi-document ACID transaction (`executeInTransaction`), and an atomic optimistic concurrency check (`__v` version match + `$inc: { __v: 1 }`) on the parent `Invoice` or `SupplierBill`.
   - **MongoDB Replica Set / Sharded Cluster Requirement:** Native MongoDB multi-document transactions require a **Replica Set** (`rs.initiate()`) or **Sharded Cluster (`mongos`)** (such as MongoDB Atlas). If connected to a standalone `mongod` node, `executeInTransaction` fails safely with `503 TRANSACTION_UNSUPPORTED` rather than silently falling back to an unsafe non-transactional read-then-write sequence.
