import React from "react";
import DocumentLedgerView from "./DocumentLedgerView";

const SupplierBills = () => (
  <DocumentLedgerView
    mode="supplierBill"
    title="Supplier Bills (Payables)"
    subtitle="Track verified vendor bills, Input Tax Credit (ITC), due dates, and settle supplier payments."
    endpoint="/api/supplier-bills"
    partyEndpoint="/api/suppliers"
    partyFieldName="supplierId"
    partyLabel="Supplier"
    numberFieldName="billNumber"
    numberLabel="Bill #"
    activeStatusValue="RECEIVED"
    activeStatusActionLabel="Mark Received"
    activeStatusEndpointSuffix="receive"
    settledLabel="Paid"
    paymentButtonLabel="Record Payment"
    supportsDiscount={false}
  />
);

export default SupplierBills;
