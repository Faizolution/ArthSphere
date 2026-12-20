import React from "react";

function Hero() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  return (
    <section className="as-hero-backdrop border-bottom">
      <div className="as-hero-grid" aria-hidden="true" />
      <div className="container py-4 py-lg-5 position-relative" style={{ zIndex: 1 }}>
        <div
          className="text-center p-4 p-md-5 rounded-4 bg-white border shadow-sm mx-auto mb-4 mb-lg-5"
          style={{ maxWidth: "960px" }}
        >
          <span className="as-eyebrow mb-3">
            <span className="as-eyebrow-dot" aria-hidden="true" />
            <span>About ArthSphere</span>
          </span>
          <h1
            className="fw-bold mb-3"
            style={{
              fontSize: "clamp(1.75rem, 3.4vw, 2.6rem)",
              letterSpacing: "-0.03em",
              color: "#0F172A",
              lineHeight: 1.18,
            }}
          >
            Financial Operations Engineered for Small Businesses.
          </h1>
          <p
            className="lead mx-auto mb-4"
            style={{ color: "#475569", maxWidth: "660px", fontSize: "1.08rem" }}
          >
            Built to eliminate cash-flow blind spots with integer-paise
            precision and explainable 13-week liquidity forecasting.
          </p>
          <a
            href={`${dashboardUrl}/signup`}
            className="btn btn-primary px-4 py-2 fw-semibold"
            style={{ borderRadius: "10px" }}
          >
            Get Started
            <i className="fa fa-arrow-right ms-2" aria-hidden="true" />
          </a>
        </div>

        <div className="row g-4">
          <div className="col-12 col-md-6">
            <div className="h-100 p-4 rounded-4 bg-white border shadow-sm">
              <h2 className="fs-5 fw-bold mb-3" style={{ color: "#4F46E5" }}>
                Why ArthSphere
              </h2>
              <p className="small mb-3" style={{ color: "#475569", lineHeight: 1.7 }}>
                Small wholesalers and service enterprises rarely fail due to lack of
                demand—they run into trouble when delayed customer payments collide
                with fixed supplier bills, payroll, and GST deadlines.
              </p>
              <p className="small mb-0" style={{ color: "#475569", lineHeight: 1.7 }}>
                ArthSphere unifies invoicing, supplier payables, and operating
                overheads into a single{" "}
                <span className="fw-semibold" style={{ color: "#047857" }}>
                  multi-tenant financial ledger
                </span>{" "}
                with exact paise arithmetic and real-time working-capital visibility.
              </p>
            </div>
          </div>

          <div className="col-12 col-md-6">
            <div className="h-100 p-4 rounded-4 bg-white border shadow-sm">
              <h2 className="fs-5 fw-bold mb-3" style={{ color: "#4F46E5" }}>
                Engineering Principles
              </h2>
              <p className="small mb-3" style={{ color: "#475569", lineHeight: 1.7 }}>
                Every transaction is protected by ACID multi-document persistence,
                optimistic concurrency checks, idempotency keys, and immutable
                audit logs.
              </p>
              <p className="small mb-0" style={{ color: "#475569", lineHeight: 1.7 }}>
                Role-Based Access Control (OWNER, ADMIN, MEMBER, VIEWER) ensures
                teams collaborate safely across one or more business entities.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default Hero;
