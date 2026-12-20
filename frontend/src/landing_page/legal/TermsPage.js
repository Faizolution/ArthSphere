import React from "react";
import { Link } from "react-router-dom";

function TermsPage() {
  return (
    <div className="container py-5" style={{ maxWidth: "860px" }}>
      <span className="badge bg-light text-dark border px-3 py-2 mb-3">
        Effective Date: 2026
      </span>
      <h1 className="fw-bold text-dark mb-4">Terms of Service</h1>
      <p className="text-muted">
        These Terms govern access to the ArthSphere web portal, Business
        Terminal, and associated APIs.
      </p>

      <h2 className="fs-5 fw-bold text-dark mt-4">1. Workspace Responsibility</h2>
      <p className="text-muted small" style={{ lineHeight: "1.7" }}>
        Workspace owners and administrators are responsible for managing invited
        team members, verifying GSTINs and tax rates on issued invoices, and
        maintaining accurate opening cash balances.
      </p>

      <h2 className="fs-5 fw-bold text-dark mt-4">2. Advisory Nature of Forecasts</h2>
      <p className="text-muted small" style={{ lineHeight: "1.7" }}>
        13-week cash runway projections, What-If simulations, and anomaly alerts
        are analytical decision-support tools based on recorded ledger data and
        do not replace statutory accounting or tax filing advice.
      </p>

      <h2 className="fs-5 fw-bold text-dark mt-4">3. Acceptable Use</h2>
      <p className="text-muted small" style={{ lineHeight: "1.7" }}>
        Users agree not to attempt cross-tenant access, bypass rate limiters, or
        tamper with webhook verification signatures.
      </p>

      <div className="mt-5 pt-3 border-top">
        <Link to="/privacy" className="text-decoration-none fw-semibold me-4">
          Privacy Policy
        </Link>
        <Link to="/support" className="text-decoration-none fw-semibold">
          Contact Support
        </Link>
      </div>
    </div>
  );
}

export default TermsPage;
