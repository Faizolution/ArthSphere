import React from "react";
import Hero from "./Hero";
import LeftSection from "./LeftSection";
import RightSection from "./RightSection";
import Universe from "./Universe";

function ProductPage() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  return (
    <>
      <Hero />
      <LeftSection
        imageURL="images/arthsphere-terminal.svg"
        productName="ArthSphere Command Terminal"
        productDescription="Track live cash balance, safety-threshold headroom, overdue receivables, and payables aging in real time from one unified dashboard."
        tryDemo={`${dashboardUrl}/login`}
        learnMore={`${dashboardUrl}/signup`}
        highlights={["Live SSE Updates", "13-Week Forecast", "Cash Floor Alerts"]}
      />
      <RightSection
        imageURL="images/arthsphere-ledger.svg"
        productName="Receivables & Payables Ledger"
        productDescription="Manage GSTIN-validated customers and suppliers, issue line-item invoices, verify supplier bills, and record idempotent partial or full payments."
        learnMore={`${dashboardUrl}/login`}
      />
      <LeftSection
        imageURL="images/arthsphere-gst.svg"
        productName="Operating Expense & GST Tracker"
        productDescription="Separate recurring overheads (rent, payroll, utilities) from supplier bills while monitoring Output GST vs. Input Tax Credit (ITC)."
        tryDemo={`${dashboardUrl}/login`}
        learnMore={`${dashboardUrl}/signup`}
        highlights={["CGST/SGST & IGST", "ML Auto-Tagging", "XLSX & PDF Exports"]}
      />
      <RightSection
        imageURL="images/arthsphere-api.svg"
        productName="OpenAPI & Audit Infrastructure"
        productDescription="Multi-tenant REST APIs backed by JWT refresh-token rotation, role-based access control, and immutable audit trails."
        learnMore={`${dashboardUrl}/login`}
      />
      <Universe />
    </>
  );
}

export default ProductPage;
