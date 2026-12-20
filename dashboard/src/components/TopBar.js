import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLedger } from "../context/LedgerContext";
import { useTheme } from "../context/ThemeContext";
import { formatCompactMoney } from "../utils/currency";
import Menu from "./Menu";

const SSE_META = {
  connected: {
    label: "Live",
    title: "Real-time ledger stream connected and synchronized",
  },
  reconnecting: {
    label: "Reconnecting",
    title: "Reconnecting to real-time ledger stream",
  },
  disconnected: {
    label: "Offline",
    title: "Real-time stream disconnected",
  },
};

const TopBar = ({ onOpenPalette }) => {
  const { business, businesses, switchBusiness } = useAuth();
  const { ledgerSummary, sseStatus } = useLedger();
  const { isDark, toggleTheme } = useTheme();
  const currency = ledgerSummary?.currency || business?.currency || "INR";

  const cashPaise = ledgerSummary?.cashPosition?.currentCashBalancePaise;
  const netWorkingPaise = ledgerSummary?.projectedNetWorkingCashPaise;
  const overdueArPaise = ledgerSummary?.accountsReceivable?.overduePaise;
  const isBelow = ledgerSummary?.cashPosition?.isBelowSafetyThreshold;

  const sseInfo = SSE_META[sseStatus] || SSE_META.disconnected;

  const handleOpenCommandPalette = () => {
    if (typeof onOpenPalette === "function") {
      onOpenPalette();
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("arthsphere:open-palette"));
    }
  };

  return (
    <header className="topbar-container">
      {/* Left: Brand & Organization Context */}
      <div className="as-topbar-left">
        <Link to="/" className="as-brand-link" aria-label="ArthSphere Home">
          <span className="as-brand-badge" aria-hidden="true">
            AS
          </span>
          <span className="as-brand-text">ArthSphere</span>
        </Link>

        {business &&
          (businesses && businesses.length > 1 ? (
            <select
              aria-label="Switch active organization"
              className="as-org-select"
              value={business.id}
              onChange={(e) => switchBusiness(e.target.value)}
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="as-org-chip" title={business.name}>
              {business.name}
            </span>
          ))}
      </div>

      {/* Center: Live Financial Strip */}
      <div className="as-live-strip" aria-label="Live financial strip">
        <div className="as-strip-metric">
          <span className="as-strip-label">CASH</span>
          <span
            className="as-strip-value"
            data-testid="topbar-cash-value"
            style={{
              color:
                cashPaise === undefined
                  ? "var(--as-text-muted)"
                  : isBelow
                    ? "var(--as-danger)"
                    : "var(--as-positive)",
            }}
          >
            {cashPaise !== undefined ? formatCompactMoney(cashPaise, currency) : "—"}
          </span>
        </div>

        <div className="as-strip-metric">
          <span className="as-strip-label">NET WC</span>
          <span
            className="as-strip-value"
            data-testid="topbar-netwc-value"
            style={{
              color:
                netWorkingPaise === undefined
                  ? "var(--as-text-muted)"
                  : netWorkingPaise < 0
                    ? "var(--as-danger)"
                    : "var(--as-accent-text)",
            }}
          >
            {netWorkingPaise !== undefined
              ? formatCompactMoney(netWorkingPaise, currency)
              : "—"}
          </span>
        </div>

        <div className="as-strip-metric">
          <span className="as-strip-label">AR OVERDUE</span>
          <span
            className="as-strip-value"
            style={{
              color:
                overdueArPaise > 0
                  ? "var(--as-warning)"
                  : "var(--as-text-subtle)",
            }}
          >
            {overdueArPaise !== undefined
              ? formatCompactMoney(overdueArPaise, currency)
              : "—"}
          </span>
        </div>
      </div>

      {/* Right: SSE Status, Command Palette Trigger, Theme Toggle & Navigation */}
      <div className="as-topbar-right">
        <div
          className="as-sse-pill"
          role="status"
          aria-label={`Live sync status: ${sseInfo.label}`}
          title={sseInfo.title}
          data-testid="sse-status-indicator"
        >
          <span className={`as-sse-dot ${sseStatus}`} aria-hidden="true" />
          <span className="as-sse-label">{sseInfo.label}</span>
        </div>

        <button
          type="button"
          className="as-cmd-trigger"
          onClick={handleOpenCommandPalette}
          aria-label="Open command palette (Ctrl + K)"
          title="Open Command Palette (Ctrl + K)"
        >
          <span className="as-cmd-label">Commands</span>
          <kbd className="as-kbd">Ctrl + K</kbd>
        </button>

        <button
          type="button"
          className="as-icon-btn"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark terminal mode"}
          title={isDark ? "Switch to Light Mode" : "Switch to Dark Terminal Mode"}
          data-testid="theme-toggle-btn"
        >
          {isDark ? "☀" : "☾"}
        </button>

        <Menu />
      </div>
    </header>
  );
};

export default TopBar;
