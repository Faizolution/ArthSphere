import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  PRICING_PLANS,
  computeAnnualSavingsPercent,
} from "../../config/pricingConfig";

function Hero() {
  const [annualBilling, setAnnualBilling] = useState(true);
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  const growthPlan = PRICING_PLANS.find((p) => p.id === "growth");
  const savingsPct = computeAnnualSavingsPercent(
    growthPlan?.monthlyPrice,
    growthPlan?.annualPrice
  );

  return (
    <section className="as-hero-backdrop pb-5">
      <div className="as-hero-grid" aria-hidden="true" />
      <div className="container position-relative" style={{ zIndex: 1 }}>
        <div className="row text-center pt-5 pb-4">
          <div className="col-12">
            <span className="as-eyebrow mb-3">
              <span className="as-eyebrow-dot" aria-hidden="true" />
              <span>Transparent SaaS Pricing</span>
            </span>
            <h1 className="as-hero-title">Simple, Predictable Plans</h1>
            <p
              className="fs-5 mt-3 mx-auto"
              style={{ maxWidth: "620px", color: "#475569" }}
            >
              Start free with exact integer-paise AR/AP ledgers and upgrade only
              when your team, forecasting, and multi-org operations expand.
            </p>

            <div
              className="as-billing-toggle mt-3"
              role="group"
              aria-label="Billing interval toggle"
            >
              <button
                type="button"
                onClick={() => setAnnualBilling(false)}
                aria-pressed={!annualBilling}
                className={`as-billing-btn${!annualBilling ? " active" : ""}`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnualBilling(true)}
                aria-pressed={annualBilling}
                className={`as-billing-btn${annualBilling ? " active" : ""}`}
              >
                Annual
                {savingsPct > 0 && (
                  <span
                    className="badge rounded-pill ms-2"
                    style={{
                      backgroundColor: annualBilling ? "#06B6D4" : "#10B981",
                      color: annualBilling ? "#0F172A" : "#FFFFFF",
                      fontSize: "0.68rem",
                    }}
                  >
                    Save {savingsPct}%
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="row g-4 mt-2 mb-4 align-items-stretch">
          {PRICING_PLANS.map((plan) => {
            const price = annualBilling ? plan.annualPrice : plan.monthlyPrice;
            const isPro = Boolean(plan.popular);

            return (
              <div key={plan.id} className="col-lg-4 col-md-6">
                <div
                  className={`as-pricing-card ${
                    isPro ? "as-pricing-card-pro" : ""
                  }`}
                >
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <div>
                      <span
                        className="text-uppercase fw-bold"
                        style={{
                          fontSize: "0.7rem",
                          letterSpacing: "0.06em",
                          color: isPro ? "#06B6D4" : "#4F46E5",
                        }}
                      >
                        {plan.tierLabel}
                      </span>
                      <h2
                        className={`fs-4 fw-bold mb-0 ${
                          isPro ? "text-white" : "text-dark"
                        }`}
                      >
                        {plan.name}
                      </h2>
                    </div>
                    {isPro && (
                      <span
                        className="badge rounded-pill px-3 py-2"
                        style={{
                          backgroundColor: "rgba(79, 70, 229, 0.35)",
                          color: "#E0E7FF",
                          border: "1px solid rgba(6, 182, 212, 0.45)",
                          fontSize: "0.72rem",
                        }}
                      >
                        Most Popular
                      </span>
                    )}
                  </div>

                  <p
                    className="small mb-3"
                    style={{ color: isPro ? "#CBD5E1" : "#475569" }}
                  >
                    {plan.tagline}
                  </p>

                  <div
                    className="mb-4 pb-3"
                    style={{
                      borderBottom: isPro
                        ? "1px solid rgba(255, 255, 255, 0.12)"
                        : "1px solid #E2E8F0",
                    }}
                  >
                    {price !== null ? (
                      <>
                        <span
                          className={`display-6 fw-bold as-num ${
                            isPro ? "text-white" : "text-dark"
                          }`}
                        >
                          ₹{price}
                        </span>
                        <span
                          className="ms-1 small"
                          style={{ color: isPro ? "#94A3B8" : "#64748B" }}
                        >
                          / month
                        </span>
                        {annualBilling && price > 0 && (
                          <div
                            className="small fw-semibold mt-1 as-num"
                            style={{ color: "#34D399" }}
                          >
                            Billed annually (₹{(price * 12).toLocaleString("en-IN")}/yr)
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="display-6 fw-bold text-dark">Custom</span>
                        <div className="small text-muted mt-1">
                          Tailored to volume &amp; SLA
                        </div>
                      </>
                    )}
                  </div>

                  <ul className="list-unstyled flex-grow-1 mb-4">
                    {plan.features.map((feat) => (
                      <li key={feat} className="as-feature-item">
                        <i
                          className="fa fa-check-circle mt-1"
                          style={{ color: isPro ? "#06B6D4" : "#10B981" }}
                          aria-hidden="true"
                        />
                        <span style={{ color: isPro ? "#F1F5F9" : "#334155" }}>
                          {feat}
                        </span>
                      </li>
                    ))}

                    {plan.unavailableFeatures?.map((feat) => (
                      <li
                        key={feat}
                        className="as-feature-item unavailable"
                      >
                        <i
                          className="fa fa-times-circle mt-1"
                          style={{ color: "#94A3B8" }}
                          aria-hidden="true"
                        />
                        <span style={{ color: "#64748B" }}>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  {plan.ctaType === "link" ? (
                    <Link
                      to="/support"
                      className="btn btn-outline-primary w-100 py-2 fw-semibold"
                      style={{ borderRadius: "10px" }}
                    >
                      {plan.ctaPricing}
                    </Link>
                  ) : (
                    <a
                      href={`${dashboardUrl}/signup`}
                      className={`btn w-100 py-2 fw-semibold ${
                        plan.ctaType === "solid"
                          ? "btn-primary"
                          : "btn-outline-primary"
                      }`}
                      style={{ borderRadius: "10px" }}
                    >
                      {plan.ctaPricing}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default Hero;
