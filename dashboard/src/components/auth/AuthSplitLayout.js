import React from "react";
import { useTheme } from "../../context/ThemeContext";

const TRUST_INDICATORS = [
  {
    title: "Integer-Paise Ledger",
    desc: "Every invoice, payment receipt, and expense persists in exact 64-bit integer minor units with ACID safety.",
  },
  {
    title: "RBAC Multi-Tenant",
    desc: "Workspace isolation with verified OWNER, ADMIN, MEMBER, and VIEWER access boundaries.",
  },
  {
    title: "Audit Trail",
    desc: "Immutable log capturing authentication, member role updates, and financial state transitions.",
  },
];

const AuthSplitLayout = ({ subtitle, children }) => {
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="as-auth-shell">
      {/* Left Brand & Trust Pane */}
      <aside className="as-auth-brand-pane">
        <div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "10px",
              marginBottom: "28px",
            }}
          >
            <span className="as-brand-badge" style={{ width: "36px", height: "36px", fontSize: "0.85rem" }}>
              AS
            </span>
            <span
              style={{
                fontSize: "1.1rem",
                fontWeight: 800,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
              }}
            >
              ARTHSPHERE
            </span>
          </div>

          <h1
            style={{
              margin: "0 0 12px 0",
              fontSize: "clamp(1.75rem, 3vw, 2.35rem)",
              fontWeight: 800,
              lineHeight: 1.16,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
            }}
          >
            The Financial Operating System for Growing Businesses.
          </h1>
          <p
            style={{
              margin: "0 0 28px 0",
              fontSize: "0.95rem",
              lineHeight: 1.6,
              color: "#CBD5E1",
              maxWidth: "460px",
            }}
          >
            {subtitle}
          </p>

          {/* Subtle Dashboard-Inspired Preview Card */}
          <div
            aria-hidden="true"
            style={{
              background: "rgba(17, 28, 46, 0.78)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              borderRadius: "12px",
              padding: "16px",
              marginBottom: "28px",
              backdropFilter: "blur(8px)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "12px",
                fontSize: "0.72rem",
                color: "#94A3B8",
              }}
            >
              <span style={{ fontWeight: 700, letterSpacing: "0.05em" }}>
                TERMINAL ARCHITECTURE
              </span>
              <span style={{ color: "#06B6D4", fontWeight: 600 }}>
                AR · AP · 13W ML
              </span>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: "10px",
              }}
            >
              {[
                { label: "Ledger Precision", val: "64-bit Paise" },
                { label: "Tax Engine", val: "GST & ITC" },
                { label: "Cash Horizon", val: "P10 / P50 / P90" },
              ].map((tile) => (
                <div
                  key={tile.label}
                  style={{
                    background: "rgba(15, 23, 42, 0.72)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    borderRadius: "8px",
                    padding: "10px",
                  }}
                >
                  <div style={{ fontSize: "0.66rem", color: "#94A3B8", marginBottom: "4px" }}>
                    {tile.label}
                  </div>
                  <div
                    className="as-num"
                    style={{ fontSize: "0.8rem", fontWeight: 700, color: "#F8FAFC" }}
                  >
                    {tile.val}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Security & Integrity Badges */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {TRUST_INDICATORS.map((item) => (
            <div
              key={item.title}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "10px",
                padding: "10px 12px",
                borderRadius: "10px",
                background: "rgba(255, 255, 255, 0.04)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: "20px",
                  height: "20px",
                  borderRadius: "999px",
                  background: "rgba(6, 182, 212, 0.18)",
                  color: "#06B6D4",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  flexShrink: 0,
                  marginTop: "2px",
                }}
              >
                ✓
              </span>
              <div>
                <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "#FFFFFF" }}>
                  {item.title}
                </div>
                <div style={{ fontSize: "0.76rem", color: "#94A3B8", lineHeight: 1.45 }}>
                  {item.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Right Authentication Form Pane */}
      <main className="as-auth-form-pane" style={{ position: "relative" }}>
        <button
          type="button"
          className="as-icon-btn"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark terminal mode"}
          style={{ position: "absolute", top: "18px", right: "18px" }}
        >
          {isDark ? "☀" : "☾"}
        </button>

        <div className="as-auth-card">{children}</div>
      </main>
    </div>
  );
};

export default AuthSplitLayout;
