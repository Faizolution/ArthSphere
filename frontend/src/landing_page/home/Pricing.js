import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  PRICING_PLANS,
  computeAnnualSavingsPercent,
} from "../../config/pricingConfig";

function Pricing() {
  const [annualBilling, setAnnualBilling] = useState(false);
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  const freePlan = PRICING_PLANS.find((p) => p.id === "starter");
  const proPlan = PRICING_PLANS.find((p) => p.id === "growth");
  const homePlans = [freePlan, proPlan].filter(Boolean);
  const savingsPct = computeAnnualSavingsPercent(
    proPlan?.monthlyPrice,
    proPlan?.annualPrice
  );

  return (
    <section className="as-section-slate py-5">
      <div className="container py-lg-4">
        <div className="row align-items-end mb-5 g-4">
          <div className="col-lg-7">
            <span className="as-eyebrow mb-3">
              <span className="as-eyebrow-dot" aria-hidden="true" />
              <span>Transparent Pricing</span>
            </span>
            <h2
              className="fw-bold mb-2"
              style={{
                fontSize: "clamp(1.75rem, 3vw, 2.3rem)",
                letterSpacing: "-0.025em",
                color: "#0F172A",
              }}
            >
              Predictable Plans That Scale With Your Ledger
            </h2>
            <p className="mb-0" style={{ color: "#475569", maxWidth: "560px" }}>
              Start managing receivables, payables, and cash-flow health at zero
              cost, and upgrade when your team and forecasting needs expand.
            </p>
          </div>

          <div className="col-lg-5 d-flex flex-column align-items-lg-end gap-2">
            <div
              className="as-billing-toggle"
              role="group"
              aria-label="Billing interval toggle"
            >
              <button
                type="button"
                className={`as-billing-btn${!annualBilling ? " active" : ""}`}
                aria-pressed={!annualBilling}
                onClick={() => setAnnualBilling(false)}
              >
                Monthly
              </button>
              <button
                type="button"
                className={`as-billing-btn${annualBilling ? " active" : ""}`}
                aria-pressed={annualBilling}
                onClick={() => setAnnualBilling(true)}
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
            <Link
              to="/pricing"
              className="text-decoration-none small fw-semibold"
              style={{ color: "#4F46E5" }}
            >
              Compare all plans &amp; custom deployment{" "}
              <i className="fa fa-long-arrow-right ms-1" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="row g-4 align-items-stretch">
          {homePlans.map((plan) => {
            const isPro = Boolean(plan.popular);
            const activePrice = annualBilling
              ? plan.annualPrice
              : plan.monthlyPrice;

            return (
              <div key={plan.id} className="col-12 col-lg-6">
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
                          fontSize: "0.72rem",
                          letterSpacing: "0.06em",
                          color: isPro ? "#06B6D4" : "#4F46E5",
                        }}
                      >
                        {plan.tierLabel}
                      </span>
                      <h3
                        className={`fs-4 fw-bold mb-0 mt-1 ${
                          isPro ? "text-white" : "text-dark"
                        }`}
                      >
                        {plan.name}
                      </h3>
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
                    className="small mb-4"
                    style={{ color: isPro ? "#CBD5E1" : "#475569" }}
                  >
                    {plan.tagline}
                  </p>

                  <div
                    className="pb-4 mb-4"
                    style={{
                      borderBottom: isPro
                        ? "1px solid rgba(255, 255, 255, 0.12)"
                        : "1px solid #E2E8F0",
                    }}
                  >
                    <div className="d-flex align-items-baseline gap-2">
                      <span
                        className={`display-5 fw-bold as-num ${
                          isPro ? "text-white" : "text-dark"
                        }`}
                        data-testid={`price-${plan.id}`}
                      >
                        ₹{activePrice}
                      </span>
                      <span
                        className="small"
                        style={{ color: isPro ? "#94A3B8" : "#64748B" }}
                      >
                        / month
                      </span>
                    </div>
                    <div
                      className="small mt-1 as-num"
                      style={{
                        minHeight: "20px",
                        color:
                          annualBilling && activePrice > 0
                            ? "#34D399"
                            : isPro
                              ? "#94A3B8"
                              : "#64748B",
                      }}
                    >
                      {activePrice === 0
                        ? "Free forever for core AR/AP ledger"
                        : annualBilling
                          ? `Billed annually (₹${(activePrice * 12).toLocaleString("en-IN")}/yr)`
                          : `Billed monthly · ₹${plan.annualPrice}/mo on annual plan`}
                    </div>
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

                  <a
                    href={`${dashboardUrl}/signup`}
                    className={`btn w-100 py-2 fw-semibold ${
                      isPro ? "btn-primary" : "btn-outline-primary"
                    }`}
                    style={{
                      borderRadius: "10px",
                      ...(isPro
                        ? {
                            background:
                              "linear-gradient(90deg, #4F46E5, #7C3AED)",
                            borderColor: "transparent",
                          }
                        : {}),
                    }}
                  >
                    {plan.ctaHome}
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default Pricing;
