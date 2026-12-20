import React from "react";
import PartyManagementView from "./PartyManagementView";

const Suppliers = () => {
  return (
    <PartyManagementView
      entityType="supplier"
      title="Suppliers"
      singularLabel="Supplier"
      pluralLabel="Suppliers"
      endpoint="/api/suppliers"
      subtitle="Manage business-scoped supplier accounts, vendor GSTINs, and payable contacts."
    />
  );
};

export default Suppliers;
