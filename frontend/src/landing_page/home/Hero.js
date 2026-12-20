import React from "react";
import HeroFinancialSandbox from "./HeroFinancialSandbox";

function Hero() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  return (
    <section className="as-hero-backdrop border-bottom">
      <div className="as-hero-grid" aria-hidden="true" />
      <div className="container py-5 position-relative" style={{ zIndex: 1 }}>
        <div className="row align-items-center g-4 g-lg-5 py-lg-3">
          {/* Left Value Proposition */}
          <div className="col-lg-6 col-md-12 text-center text-lg-start">
            <div className="as-eyebrow mb-3">
              <span className="as-eyebrow-dot" aria-hidden="true" />
              <span>64-bit Paise Ledger · 13-Week ML Runway</span>
            </div>

            <h1 className="as-hero-title mb-3">
              Predict Cash Deficits.
              <br />
              <span className="as-hero-accent">Operate With Confidence.</span>
            </h1>

            <p
              className="lead mt-3 mx-auto mx-lg-0"
              style={{ color: "#475569", maxWidth: "540px", fontSize: "1.1rem" }}
            >
              AI-powered cash flow intelligence for small businesses. Connect your
              invoices, expenses, and obligations for an explainable 13-week
              liquidity forecast.
            </p>

            <p
              className="small mb-4"
              style={{ color: "#64748B", maxWidth: "520px" }}
            >
              Built for small wholesalers and service enterprises managing
              unpredictable customer payment timings.
            </p>

            <div className="d-flex gap-3 justify-content-center justify-content-lg-start flex-wrap mt-2">
              <a
                href={`${dashboardUrl}/signup`}
                className="btn btn-primary fs-6 px-4 py-2"
                style={{ borderRadius: "10px" }}
              >
                Get Started
                <i className="fa fa-arrow-right ms-2" aria-hidden="true" />
              </a>

              <a
                href={`${dashboardUrl}/login`}
                className="btn btn-outline-primary fs-6 px-4 py-2"
                style={{ borderRadius: "10px" }}
              >
                Sign In to Terminal
              </a>
            </div>

            <div className="d-flex flex-wrap gap-3 justify-content-center justify-content-lg-start mt-4 pt-2 small" style={{ color: "#475569" }}>
              <span>
                <i className="fa fa-check-circle me-1" style={{ color: "#10B981" }} aria-hidden="true" />
                64-bit Paise Ledger
              </span>
              <span>
                <i className="fa fa-check-circle me-1" style={{ color: "#10B981" }} aria-hidden="true" />
                GST &amp; NPCI UPI QR
              </span>
              <span>
                <i className="fa fa-check-circle me-1" style={{ color: "#10B981" }} aria-hidden="true" />
                13-Week ML Forecast
              </span>
              <span>
                <i className="fa fa-check-circle me-1" style={{ color: "#10B981" }} aria-hidden="true" />
                Multi-Org RBAC
              </span>
            </div>
          </div>

          {/* Right Interactive Financial Sandbox */}
          <div className="col-lg-6 col-md-12">
            <HeroFinancialSandbox />
          </div>
        </div>
      </div>
    </section>
  );
}

export default Hero;
