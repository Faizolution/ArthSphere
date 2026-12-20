import React from "react";
import { Link } from "react-router-dom";

function Stats() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  return (
    <section className="as-section-ambient py-5">
      <div className="container p-2 p-md-3">
        <div className="row p-2 p-md-4 align-items-center">
        <div
          className="col-12 col-md-6 p-3 p-md-5 position-relative"
          style={{ zIndex: 2 }}
        >
          <h1 className="fs-2 mb-4 mb-md-5">Operate with Financial Clarity</h1>

          <h2 className="fs-4">Exact Paise-Level Precision</h2>
          <p className="text-muted">
            Every invoice, receipt, supplier bill, and operating expense is
            stored in exact integer minor units (paise) to eliminate
            floating-point drift.
          </p>

          <h2 className="fs-4">ACID Transactions &amp; Auditability</h2>
          <p className="text-muted">
            Concurrent payments are protected with optimistic concurrency
            controls, idempotency keys, and an immutable audit trail.
          </p>

          <h2 className="fs-4">Multi-Business Workspace</h2>
          <p className="text-muted">
            Manage multiple business units with granular OWNER, ADMIN, MEMBER,
            and VIEWER permissions from a single terminal.
          </p>

          <h2 className="fs-4">Early Cash Deficit Warnings</h2>
          <p className="text-muted">
            Monitor safety-threshold headroom, overdue receivables, and upcoming
            payables before liquidity crunches happen.
          </p>
        </div>

        <div
          className="col-12 col-md-6 p-3 p-md-5 text-center position-relative"
          style={{ zIndex: 1 }}
        >
          <div
            className="arthsphere-orbit-stage"
            aria-label="ArthSphere Ecosystem Orbit"
          >
            <div className="arthsphere-orbit-ring arthsphere-orbit-ring-outer">
              <span
                className="arthsphere-orbit-dot"
                style={{ top: "-6px", left: "50%", transform: "translateX(-50%)" }}
              />
              <span
                className="arthsphere-orbit-dot green"
                style={{ bottom: "-6px", left: "50%", transform: "translateX(-50%)" }}
              />
            </div>

            <div className="arthsphere-orbit-ring arthsphere-orbit-ring-mid">
              <span
                className="arthsphere-orbit-dot green"
                style={{ top: "50%", right: "-6px", transform: "translateY(-50%)" }}
              />
              <span
                className="arthsphere-orbit-dot"
                style={{ top: "50%", left: "-6px", transform: "translateY(-50%)" }}
              />
            </div>

            <div className="arthsphere-orbit-ring arthsphere-orbit-ring-inner" />

            <div className="arthsphere-orbit-core">
              <i
                className="fa fa-line-chart mb-1"
                aria-hidden="true"
                style={{ fontSize: "1.35rem" }}
              />
              <span style={{ fontSize: "0.78rem", fontWeight: 700, letterSpacing: "0.5px" }}>
                ARTHSPHERE
              </span>
              <span style={{ fontSize: "0.62rem", opacity: 0.8 }}>
                Paise Ledger
              </span>
            </div>

            <span
              className="arthsphere-orbit-badge"
              style={{ top: "8%", left: "8%" }}
            >
              Invoices &amp; UPI QR
            </span>
            <span
              className="arthsphere-orbit-badge"
              style={{ top: "14%", right: "4%", color: "#4F46E5" }}
            >
              13W ML Forecast
            </span>
            <span
              className="arthsphere-orbit-badge"
              style={{ bottom: "20%", left: "4%" }}
            >
              Bank CSV Sync
            </span>
            <span
              className="arthsphere-orbit-badge"
              style={{ bottom: "10%", right: "8%", color: "#0891B2" }}
            >
              GST &amp; ITC
            </span>
          </div>

          <div className="text-center mt-4 d-flex justify-content-center flex-wrap gap-3">
            <Link
              to="/product"
              className="text-decoration-none mx-2 mx-md-3 fw-semibold"
              style={{ whiteSpace: "nowrap", color: "#4F46E5" }}
            >
              Explore Platform{" "}
              <i className="fa fa-long-arrow-right" aria-hidden="true"></i>
            </Link>

            <a
              href={`${dashboardUrl}/login`}
              className="text-decoration-none mx-2 mx-md-3 fw-semibold"
              style={{ whiteSpace: "nowrap", color: "#0F172A" }}
            >
              Open Terminal{" "}
              <i className="fa fa-long-arrow-right" aria-hidden="true"></i>
            </a>
          </div>
        </div>
      </div>
      </div>
    </section>
  );
}

export default Stats;
