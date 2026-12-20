import React from "react";

function Awards() {
  return (
    <section className="as-section-slate py-5">
      <div className="container py-lg-4">
        <div className="text-center mx-auto mb-5" style={{ maxWidth: "680px" }}>
          <span className="as-eyebrow mb-3">
            <span className="as-eyebrow-dot" aria-hidden="true" />
            <span>Platform Capabilities</span>
          </span>
          <h2
            className="fw-bold mb-3"
            style={{
              fontSize: "clamp(1.75rem, 3vw, 2.35rem)",
              letterSpacing: "-0.025em",
              color: "#0F172A",
            }}
          >
            Engineered for Modern Financial Operations
          </h2>
          <p className="mb-0" style={{ color: "#475569", fontSize: "1.02rem" }}>
            Six integrated modules built on integer-paise invariants, GST
            compliance, and explainable 13-week cash forecasting.
          </p>
        </div>

        <div className="as-bento-grid">
          {/* Card 1: AI Cash Flow Intelligence (Wide 7 cols, dark surface) */}
          <article className="as-bento-card as-bento-card-dark as-bento-span-7">
            <div>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <span
                  className="as-bento-icon"
                  style={{
                    backgroundColor: "rgba(6, 182, 212, 0.14)",
                    borderColor: "rgba(6, 182, 212, 0.3)",
                    color: "#06B6D4",
                  }}
                >
                  <i className="fa fa-line-chart" aria-hidden="true" />
                </span>
                <span
                  className="badge rounded-pill"
                  style={{
                    backgroundColor: "rgba(79, 70, 229, 0.25)",
                    color: "#E0E7FF",
                    border: "1px solid rgba(124, 58, 237, 0.45)",
                    fontSize: "0.72rem",
                    padding: "0.35rem 0.7rem",
                  }}
                >
                  13-Week Horizon
                </span>
              </div>
              <h3 className="fs-5 fw-bold mb-2 text-white">
                AI Cash Flow Intelligence
              </h3>
              <p
                className="small mb-0"
                style={{ color: "#CBD5E1", lineHeight: 1.6 }}
              >
                Probabilistic 13-week financial forecasting models receivables
                timing and recurring expenses across P10 downside, P50 expected,
                and P90 optimistic bands.
              </p>
            </div>

            <div className="as-bento-visual">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span
                  className="as-num"
                  style={{ fontSize: "0.72rem", color: "#94A3B8" }}
                >
                  W1 → W13 FORECAST BANDS
                </span>
                <span
                  className="as-num"
                  style={{ fontSize: "0.72rem", color: "#06B6D4" }}
                >
                  P10 / P50 / P90
                </span>
              </div>
              <svg
                viewBox="0 0 360 88"
                className="w-100"
                style={{ height: "84px", display: "block" }}
                role="img"
                aria-label="Miniature P10, P50, P90 13-week forecast visualization"
              >
                <path
                  d="M8,62 L64,54 L120,46 L176,38 L232,26 L288,18 L352,10 L352,66 L288,68 L232,64 L176,64 L120,66 L64,68 L8,70 Z"
                  fill="rgba(79, 70, 229, 0.22)"
                />
                <path
                  d="M8,62 L64,54 L120,46 L176,38 L232,26 L288,18 L352,10"
                  fill="none"
                  stroke="#06B6D4"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <path
                  d="M8,66 L64,61 L120,55 L176,50 L232,43 L288,36 L352,29"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d="M8,70 L64,68 L120,66 L176,64 L232,64 L288,68 L352,66"
                  fill="none"
                  stroke="#F87171"
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                />
                <circle cx="352" cy="29" r="4" fill="#06B6D4" />
              </svg>
              <div className="d-flex justify-content-between mt-1 as-num" style={{ fontSize: "0.7rem", color: "#94A3B8" }}>
                <span>P10: ₹4.15L</span>
                <span className="text-white fw-semibold">P50: ₹6.92L</span>
                <span style={{ color: "#06B6D4" }}>P90: ₹8.40L</span>
              </div>
            </div>
          </article>

          {/* Card 2: GST-Ready Financial Management (5 cols) */}
          <article className="as-bento-card as-bento-span-5">
            <div>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <span className="as-bento-icon">
                  <i className="fa fa-percent" aria-hidden="true" />
                </span>
                <span
                  className="badge rounded-pill"
                  style={{
                    backgroundColor: "#EEF2FF",
                    color: "#4F46E5",
                    fontSize: "0.72rem",
                    padding: "0.35rem 0.7rem",
                  }}
                >
                  CGST · SGST · ITC
                </span>
              </div>
              <h3 className="fs-5 fw-bold mb-2" style={{ color: "#0F172A" }}>
                GST-Ready Financial Management
              </h3>
              <p className="small mb-0" style={{ color: "#475569", lineHeight: 1.6 }}>
                Automatic intra-state CGST/SGST and inter-state IGST tax
                breakdowns paired with Input Tax Credit tracking.
              </p>
            </div>

            <div className="as-bento-visual">
              <div className="d-flex justify-content-between small mb-1" style={{ color: "#475569" }}>
                <span>Taxable Value</span>
                <span className="as-num fw-semibold text-dark">₹1,00,000.00</span>
              </div>
              <div className="d-flex justify-content-between small mb-1" style={{ color: "#475569" }}>
                <span>CGST (9%)</span>
                <span className="as-num text-dark">₹9,000.00</span>
              </div>
              <div className="d-flex justify-content-between small mb-2" style={{ color: "#475569" }}>
                <span>SGST (9%)</span>
                <span className="as-num text-dark">₹9,000.00</span>
              </div>
              <div
                className="d-flex justify-content-between pt-2 border-top small fw-bold"
                style={{ color: "#4F46E5" }}
              >
                <span>Invoice Total</span>
                <span className="as-num">₹1,18,000.00</span>
              </div>
            </div>
          </article>

          {/* Card 3: Precision Accounting (5 cols) */}
          <article className="as-bento-card as-bento-span-5">
            <div>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <span
                  className="as-bento-icon"
                  style={{
                    color: "#0891B2",
                    backgroundColor: "rgba(6, 182, 212, 0.1)",
                    borderColor: "rgba(6, 182, 212, 0.25)",
                  }}
                >
                  <i className="fa fa-calculator" aria-hidden="true" />
                </span>
                <span
                  className="badge rounded-pill as-num"
                  style={{
                    backgroundColor: "#0F172A",
                    color: "#FFFFFF",
                    fontSize: "0.72rem",
                    padding: "0.35rem 0.75rem",
                  }}
                >
                  64-bit Precision
                </span>
              </div>
              <h3 className="fs-5 fw-bold mb-2" style={{ color: "#0F172A" }}>
                Precision Accounting
              </h3>
              <p className="small mb-0" style={{ color: "#475569", lineHeight: 1.6 }}>
                Every ledger entry persists as exact integer paise to prevent
                IEEE-754 floating-point drift across invoices and receipts.
              </p>
            </div>

            <div className="as-bento-visual">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="small fw-semibold" style={{ color: "#334155" }}>
                  Stored Minor Units
                </span>
                <span
                  className="as-num badge"
                  style={{
                    backgroundColor: "#ECFDF5",
                    color: "#047857",
                    border: "1px solid #A7F3D0",
                  }}
                >
                  0.00 Drift
                </span>
              </div>
              <div
                className="p-2 rounded-2 as-num"
                style={{
                  backgroundColor: "#0F172A",
                  color: "#E2E8F0",
                  fontSize: "0.76rem",
                }}
              >
                <div>
                  <span style={{ color: "#94A3B8" }}>amountPaise:</span>{" "}
                  <span style={{ color: "#06B6D4" }}>11800000</span>
                </div>
                <div>
                  <span style={{ color: "#94A3B8" }}>formatted:</span>{" "}
                  <span style={{ color: "#34D399" }}>"₹1,18,000.00"</span>
                </div>
              </div>
            </div>
          </article>

          {/* Card 4: Secure Role-Based Access (7 cols) */}
          <article className="as-bento-card as-bento-span-7">
            <div>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <span
                  className="as-bento-icon"
                  style={{
                    color: "#7C3AED",
                    backgroundColor: "rgba(124, 58, 237, 0.1)",
                    borderColor: "rgba(124, 58, 237, 0.22)",
                  }}
                >
                  <i className="fa fa-shield" aria-hidden="true" />
                </span>
                <div className="d-flex flex-wrap gap-1">
                  <span
                    className="badge rounded-pill"
                    style={{ backgroundColor: "#0F172A", color: "#FFFFFF" }}
                  >
                    Admin
                  </span>
                  <span
                    className="badge rounded-pill"
                    style={{ backgroundColor: "#EEF2FF", color: "#4F46E5", border: "1px solid #C7D2FE" }}
                  >
                    Manager
                  </span>
                  <span
                    className="badge rounded-pill"
                    style={{ backgroundColor: "#ECFEFF", color: "#0E7490", border: "1px solid #A5F3FC" }}
                  >
                    Staff
                  </span>
                </div>
              </div>
              <h3 className="fs-5 fw-bold mb-2" style={{ color: "#0F172A" }}>
                Secure Role-Based Access
              </h3>
              <p className="small mb-0" style={{ color: "#475569", lineHeight: 1.6 }}>
                Multi-tenant RBAC isolates workspaces and enforces permissions
                from daily invoicing to sensitive cash-floor and audit controls.
              </p>
            </div>

            <div className="as-bento-visual">
              <div className="table-responsive">
                <table className="table table-sm mb-0 align-middle" style={{ fontSize: "0.76rem" }}>
                  <thead>
                    <tr className="text-muted">
                      <th className="border-0 ps-0 fw-semibold">Capability</th>
                      <th className="border-0 text-center fw-semibold">Admin</th>
                      <th className="border-0 text-center fw-semibold">Manager</th>
                      <th className="border-0 text-center fw-semibold">Staff</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="ps-0 text-dark fw-medium">Invoices &amp; Receipts</td>
                      <td className="text-center text-success">✓</td>
                      <td className="text-center text-success">✓</td>
                      <td className="text-center text-success">✓</td>
                    </tr>
                    <tr>
                      <td className="ps-0 text-dark fw-medium">Cash Floor &amp; Settings</td>
                      <td className="text-center text-success">✓</td>
                      <td className="text-center text-success">✓</td>
                      <td className="text-center text-muted">—</td>
                    </tr>
                    <tr>
                      <td className="ps-0 border-0 text-dark fw-medium">Immutable Audit Trail</td>
                      <td className="border-0 text-center text-success">✓</td>
                      <td className="border-0 text-center text-muted">—</td>
                      <td className="border-0 text-center text-muted">—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </article>

          {/* Card 5: Integrated Business Operations (6 cols) */}
          <article className="as-bento-card as-bento-span-6">
            <div>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <span className="as-bento-icon">
                  <i className="fa fa-cubes" aria-hidden="true" />
                </span>
                <span className="small fw-semibold" style={{ color: "#64748B" }}>
                  Unified AR / AP Hub
                </span>
              </div>
              <h3 className="fs-5 fw-bold mb-2" style={{ color: "#0F172A" }}>
                Integrated Business Operations
              </h3>
              <p className="small mb-0" style={{ color: "#475569", lineHeight: 1.6 }}>
                Connect customer invoices, operating expenses, supplier bills,
                and settlement receipts inside one ACID-safe ledger.
              </p>
            </div>

            <div className="as-bento-visual">
              <div className="row g-2 text-center">
                {[
                  { label: "Invoices", meta: "AR Aging", icon: "fa-file-text-o", color: "#4F46E5" },
                  { label: "Expenses", meta: "AI Tagged", icon: "fa-credit-card", color: "#7C3AED" },
                  { label: "Suppliers", meta: "GST Bills", icon: "fa-truck", color: "#0891B2" },
                  { label: "Payments", meta: "Idempotent", icon: "fa-check-square-o", color: "#059669" },
                ].map((mod) => (
                  <div key={mod.label} className="col-6 col-sm-3">
                    <div className="bg-white border rounded-3 p-2 h-100">
                      <i
                        className={`fa ${mod.icon} mb-1`}
                        style={{ color: mod.color, fontSize: "0.95rem" }}
                        aria-hidden="true"
                      />
                      <div className="fw-semibold text-dark" style={{ fontSize: "0.75rem" }}>
                        {mod.label}
                      </div>
                      <div className="text-muted" style={{ fontSize: "0.66rem" }}>
                        {mod.meta}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </article>

          {/* Card 6: Digital Payment Infrastructure (6 cols) */}
          <article className="as-bento-card as-bento-span-6">
            <div>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <span
                  className="as-bento-icon"
                  style={{
                    color: "#059669",
                    backgroundColor: "rgba(16, 185, 129, 0.1)",
                    borderColor: "rgba(16, 185, 129, 0.25)",
                  }}
                >
                  <i className="fa fa-qrcode" aria-hidden="true" />
                </span>
                <span
                  className="badge rounded-pill"
                  style={{
                    backgroundColor: "#ECFDF5",
                    color: "#047857",
                    fontSize: "0.72rem",
                    padding: "0.35rem 0.7rem",
                  }}
                >
                  NPCI UPI &amp; CSV Sync
                </span>
              </div>
              <h3 className="fs-5 fw-bold mb-2" style={{ color: "#0F172A" }}>
                Digital Payment Infrastructure
              </h3>
              <p className="small mb-0" style={{ color: "#475569", lineHeight: 1.6 }}>
                Embed scannable UPI QR payment links directly in GST invoice
                PDFs and reconcile incoming bank settlements automatically.
              </p>
            </div>

            <div className="as-bento-visual">
              <div className="d-flex align-items-center gap-3">
                <div
                  className="bg-white border rounded-3 p-2 flex-shrink-0"
                  aria-label="Miniature UPI QR illustration"
                >
                  <svg width="52" height="52" viewBox="0 0 52 52" role="img" aria-hidden="true">
                    <rect x="2" y="2" width="16" height="16" rx="2" fill="none" stroke="#0F172A" strokeWidth="3" />
                    <rect x="7" y="7" width="6" height="6" fill="#4F46E5" />
                    <rect x="34" y="2" width="16" height="16" rx="2" fill="none" stroke="#0F172A" strokeWidth="3" />
                    <rect x="39" y="7" width="6" height="6" fill="#0F172A" />
                    <rect x="2" y="34" width="16" height="16" rx="2" fill="none" stroke="#0F172A" strokeWidth="3" />
                    <rect x="7" y="39" width="6" height="6" fill="#0F172A" />
                    <rect x="23" y="4" width="5" height="5" fill="#0F172A" />
                    <rect x="23" y="14" width="5" height="5" fill="#4F46E5" />
                    <rect x="4" y="23" width="6" height="5" fill="#0F172A" />
                    <rect x="15" y="23" width="6" height="5" fill="#06B6D4" />
                    <rect x="25" y="24" width="8" height="8" rx="1.5" fill="#4F46E5" />
                    <rect x="37" y="23" width="5" height="5" fill="#0F172A" />
                    <rect x="24" y="36" width="6" height="6" fill="#0F172A" />
                    <rect x="34" y="36" width="6" height="6" fill="#06B6D4" />
                    <rect x="43" y="42" width="6" height="6" fill="#0F172A" />
                  </svg>
                </div>
                <div className="flex-grow-1 min-w-0">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="fw-semibold text-dark small">INV-2026-0412</span>
                    <span
                      className="badge"
                      style={{
                        backgroundColor: "#ECFDF5",
                        color: "#047857",
                        fontSize: "0.66rem",
                      }}
                    >
                      Matched
                    </span>
                  </div>
                  <div className="as-num small fw-bold text-dark">₹48,500.00 settled</div>
                  <div className="text-muted" style={{ fontSize: "0.71rem" }}>
                    UPI Ref · Auto-reconciled to bank statement
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

export default Awards;
