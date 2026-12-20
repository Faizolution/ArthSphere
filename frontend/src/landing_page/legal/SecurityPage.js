import React from "react";
import { Link } from "react-router-dom";

const CONTROLS = [
  {
    title: "Exact 64-Bit Integer Paise Arithmetic",
    icon: "fa-calculator",
    detail:
      "All invoices, payment receipts, supplier bills, and operating expenses are persisted in integer minor units (paise) to prevent IEEE-754 floating-point rounding drift.",
  },
  {
    title: "Multi-Tenant Isolation (x-business-id)",
    icon: "fa-building",
    detail:
      "Every financial query and mutation is scoped by verified business membership. Cross-tenant IDs are rejected at middleware and service integrity boundaries.",
  },
  {
    title: "4-Tier Role-Based Access Control",
    icon: "fa-users",
    detail:
      "Granular OWNER, ADMIN, MEMBER, and VIEWER enforcement separates daily bookkeeping from sensitive cash-floor edits, member invitations, and audit access.",
  },
  {
    title: "JWT Access + Refresh Token Rotation",
    icon: "fa-key",
    detail:
      "Short-lived JWT access tokens paired with revocable refresh tokens, Helmet security headers, rate-limited auth endpoints, and NoSQL input sanitization.",
  },
  {
    title: "ACID Transactions & Idempotency Keys",
    icon: "fa-database",
    detail:
      "Payment settlements and bank reconciliation batches execute inside MongoDB replica-set sessions with idempotency keys to eliminate duplicate postings.",
  },
  {
    title: "HMAC-SHA256 Webhooks & Audit Trail",
    icon: "fa-shield",
    detail:
      "Inbound Razorpay and Setu AA webhooks undergo constant-time HMAC signature checks, and every state change writes an immutable audit log entry.",
  },
];

function SecurityPage() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  return (
    <div className="container py-5">
      <div className="text-center mb-5">
        <span className="badge bg-primary bg-opacity-10 text-primary px-3 py-2 rounded-pill mb-3 fw-semibold">
          Security &amp; Compliance
        </span>
        <h1 className="display-5 fw-bold text-dark">
          Built Around Financial Integrity
        </h1>
        <p className="text-muted fs-5 mx-auto mt-3" style={{ maxWidth: "680px" }}>
          ArthSphere combines deterministic accounting invariants with modern
          API security so small businesses and finance teams can operate with
          audit-grade confidence.
        </p>
      </div>

      <div className="row g-4 mb-5">
        {CONTROLS.map((ctrl) => (
          <div key={ctrl.title} className="col-md-6 col-lg-4">
            <div className="card h-100 border shadow-sm p-4" style={{ borderRadius: "12px" }}>
              <div className="text-primary fs-3 mb-3">
                <i className={`fa ${ctrl.icon}`} aria-hidden="true"></i>
              </div>
              <h2 className="fs-5 fw-bold text-dark">{ctrl.title}</h2>
              <p className="text-muted small mb-0" style={{ lineHeight: "1.65" }}>
                {ctrl.detail}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="p-4 p-md-5 bg-light border rounded-3 text-center">
        <h3 className="fw-bold text-dark">Inspect Our Live OpenAPI Specification</h3>
        <p className="text-muted mb-4">
          Review endpoint schemas, authentication headers, and response models
          directly in Swagger UI, or launch your workspace.
        </p>
        <div className="d-flex justify-content-center gap-3 flex-wrap">
          <a
            href={`${dashboardUrl}/signup`}
            className="btn btn-primary px-4 fw-semibold"
          >
            Create Secure Workspace
          </a>
          <Link to="/support" className="btn btn-outline-dark px-4 fw-semibold">
            Security Inquiries
          </Link>
        </div>
      </div>
    </div>
  );
}

export default SecurityPage;
