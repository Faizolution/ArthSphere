import React from "react";

function Universe() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  return (
    <div className="container mt-5">
      <div className="row text-center">
        <h1>The ArthSphere Ecosystem</h1>
        <p className="text-center text-muted">
          Core financial modules built around integer-paise accuracy and
          multi-tenant security
        </p>

        <div className="col-md-4 p-3 mt-4">
          <h5 className="fw-bold text-primary">Accounts Receivable</h5>
          <p className="text-small text-muted">
            Draft, issue, and settle customer invoices with partial receipts
          </p>
        </div>
        <div className="col-md-4 p-3 mt-4">
          <h5 className="fw-bold text-primary">Accounts Payable</h5>
          <p className="text-small text-muted">
            Track supplier bills, due dates, and vendor payment histories
          </p>
        </div>
        <div className="col-md-4 p-3 mt-4">
          <h5 className="fw-bold text-primary">Operating Overheads</h5>
          <p className="text-small text-muted">
            Categorized rent, payroll, utilities, and logistics cash outflows
          </p>
        </div>
        <div className="col-md-4 p-3 mt-4">
          <h5 className="fw-bold text-primary">GST &amp; ITC Visibility</h5>
          <p className="text-small text-muted">
            GSTIN-validated counterparties and net GST liability tracking
          </p>
        </div>
        <div className="col-md-4 p-3 mt-4">
          <h5 className="fw-bold text-primary">Multi-Org RBAC</h5>
          <p className="text-small text-muted">
            Switch businesses seamlessly with OWNER, ADMIN, MEMBER, and VIEWER
            roles
          </p>
        </div>
        <div className="col-md-4 p-3 mt-4">
          <h5 className="fw-bold text-primary">Immutable Audit Trail</h5>
          <p className="text-small text-muted">
            Complete forensic log of auth, RBAC, and financial state changes
          </p>
        </div>

        <div className="col-12 mt-4 mb-5">
          <a
            href={`${dashboardUrl}/signup`}
            className="p-2 px-4 btn btn-primary fs-5"
          >
            Create Business Account
          </a>
        </div>
      </div>
    </div>
  );
}

export default Universe;
