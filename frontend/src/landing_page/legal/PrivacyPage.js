import React from "react";
import { Link } from "react-router-dom";

function PrivacyPage() {
  return (
    <div className="container py-5" style={{ maxWidth: "860px" }}>
      <span className="badge bg-light text-dark border px-3 py-2 mb-3">
        Effective Date: 2026
      </span>
      <h1 className="fw-bold text-dark mb-4">Privacy Policy</h1>
      <p className="text-muted">
        ArthSphere respects the confidentiality of every business workspace,
        counterparty directory, and financial ledger managed on our platform.
      </p>

      <h2 className="fs-5 fw-bold text-dark mt-4">1. Data We Process</h2>
      <p className="text-muted small" style={{ lineHeight: "1.7" }}>
        We store account credentials (salted bcrypt hashes), business profiles
        (name, currency, GSTIN, UPI VPA), customer/supplier records, invoices,
        supplier bills, operating expenses, reconciliation batches, and audit logs
        strictly scoped to your authorized workspace.
      </p>

      <h2 className="fs-5 fw-bold text-dark mt-4">2. Tenant Isolation &amp; Access</h2>
      <p className="text-muted small" style={{ lineHeight: "1.7" }}>
        Every authenticated request validates both user identity and active
        business membership (`OWNER`, `ADMIN`, `MEMBER`, or `VIEWER`). Financial
        records are never shared across unrelated business organizations.
      </p>

      <h2 className="fs-5 fw-bold text-dark mt-4">3. Open Banking &amp; Payments</h2>
      <p className="text-muted small" style={{ lineHeight: "1.7" }}>
        Optional integrations such as Razorpay Payment Links, Plaid Sandbox, and
        Setu Account Aggregator operate only when explicitly configured and
        authorized by workspace administrators.
      </p>

      <div className="mt-5 pt-3 border-top">
        <Link to="/security" className="text-decoration-none fw-semibold me-4">
          Security &amp; Compliance
        </Link>
        <Link to="/terms" className="text-decoration-none fw-semibold">
          Terms of Service
        </Link>
      </div>
    </div>
  );
}

export default PrivacyPage;
