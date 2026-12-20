import React from "react";
import PartyManagementView from "./PartyManagementView";

const Customers = () => {
  return (
    <PartyManagementView
      entityType="customer"
      title="Customers"
      singularLabel="Customer"
      pluralLabel="Customers"
      endpoint="/api/customers"
      subtitle="Manage business-scoped customer accounts, GSTIN identifiers, and billing contacts."
    />
  );
};

export default Customers;
