import React from "react";
import { Link } from "react-router-dom";

function Hero({ searchQuery = "", onSearchChange = () => {} }) {
  const apiUrl = process.env.REACT_APP_API_URL || "http://localhost:3002";

  return (
    <section className="py-4 py-lg-5" id="supportHero">
      <div className="container">
        <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 pb-4 mb-4 border-bottom border-light border-opacity-25">
          <div>
            <span
              className="text-uppercase fw-semibold d-block mb-1"
              style={{ fontSize: "0.72rem", letterSpacing: "0.08em", color: "#67E8F9" }}
            >
              Knowledge Base &amp; Onboarding
            </span>
            <h4 className="mb-0 fw-bold">ArthSphere Support &amp; Help Center</h4>
          </div>
          <div className="d-flex gap-3 flex-wrap small">
            <Link to="/security" className="text-decoration-none fw-semibold">
              Security &amp; Compliance
            </Link>
            <a
              href={`${apiUrl}/api/docs`}
              target="_blank"
              rel="noreferrer"
              className="text-decoration-none fw-semibold"
            >
              Swagger API Docs
            </a>
          </div>
        </div>

        <div className="row g-4 align-items-start">
          <div className="col-12 col-lg-7">
            <h1
              className="fw-bold mb-3"
              style={{ fontSize: "clamp(1.35rem, 2.5vw, 1.85rem)", lineHeight: 1.3 }}
            >
              Search guides for GST invoicing, cash forecasting, or team roles
            </h1>
            <input
              type="search"
              aria-label="Search ArthSphere help topics"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Eg. opening cash balance, GSTIN, UPI QR, bank CSV, RBAC..."
            />
            <div className="d-flex flex-wrap gap-2 mt-3">
              <button
                type="button"
                onClick={() => onSearchChange("GSTIN")}
                className="as-support-chip"
              >
                GSTIN &amp; ITC
              </button>
              <button
                type="button"
                onClick={() => onSearchChange("UPI")}
                className="as-support-chip"
              >
                UPI QR Invoices
              </button>
              <button
                type="button"
                onClick={() => onSearchChange("forecast")}
                className="as-support-chip"
              >
                13-Week Forecast
              </button>
              <button
                type="button"
                onClick={() => onSearchChange("RBAC")}
                className="as-support-chip"
              >
                Team RBAC
              </button>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  className="btn btn-sm btn-light text-dark rounded-pill px-3 fw-semibold"
                >
                  Clear Filter
                </button>
              )}
            </div>
          </div>

          <div className="col-12 col-lg-5">
            <div
              className="rounded-4 p-3 p-md-4"
              style={{
                background: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.16)",
              }}
            >
              <h2 className="fs-5 fw-bold mb-3">Quick Onboarding Checklist</h2>
              <ol className="mb-0 ps-3 small" style={{ lineHeight: "1.8", color: "#E2E8F0" }}>
                <li className="mb-1">
                  <Link to="/signup">Create your business workspace</Link> and set
                  your opening cash &amp; safety threshold.
                </li>
                <li className="mb-1">
                  Add your business GSTIN &amp; UPI VPA in Terminal Settings for
                  automatic CGST/SGST vs. IGST PDFs.
                </li>
                <li>
                  Review <Link to="/about">Platform Architecture</Link> and{" "}
                  <Link to="/security">Security Controls</Link>.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default Hero;
