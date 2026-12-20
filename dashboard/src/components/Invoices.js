import React from "react";
import DocumentLedgerView from "./DocumentLedgerView";

const Invoices = () => (
  <DocumentLedgerView
    mode="invoice"
    title="Invoices (Receivables)"
    subtitle="Create GST-ready customer invoices, issue bills, and record idempotent payment receipts in paise."
    endpoint="/api/invoices"
    partyEndpoint="/api/customers"
    partyFieldName="customerId"
    partyLabel="Customer"
    numberFieldName="invoiceNumber"
    numberLabel="Invoice #"
    activeStatusValue="ISSUED"
    activeStatusActionLabel="Issue"
    activeStatusEndpointSuffix="issue"
    settledLabel="Received"
    paymentButtonLabel="Record Receipt"
    supportsDiscount={true}
  />
);

export default Invoices;
