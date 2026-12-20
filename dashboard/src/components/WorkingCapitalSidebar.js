import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLedger } from "../context/LedgerContext";
import { formatMoney } from "../utils/currency";
import { DoughnutChart } from "./DoughnoutChart";

const CHART_COLORS = [
  "rgba(79, 70, 229, 0.82)",
  "rgba(6, 182, 212, 0.82)",
  "rgba(124, 58, 237, 0.82)",
  "rgba(16, 185, 129, 0.82)",
  "rgba(245, 158, 11, 0.82)",
  "rgba(239, 68, 68, 0.82)",
];

const WorkingCapitalSidebar = () => {
  const { business } = useAuth();
  const { ledgerSummary, expenseCategories, loading, lastLiveEvent } = useLedger();
  const currency = ledgerSummary?.currency || business?.currency || "INR";

  const cashPos = ledgerSummary?.cashPosition;
  const ar = ledgerSummary?.accountsReceivable;
  const ap = ledgerSummary?.accountsPayable;

  const hasExpenses = expenseCategories.length > 0;
  const chartData = {
    labels: expenseCategories.map((c) => c.category),
    datasets: [
      {
        label: "Expenses",
        data: expenseCategories.map((c) => Number((c.totalPaise / 100).toFixed(2))),
        backgroundColor: expenseCategories.map(
          (_, idx) => CHART_COLORS[idx % CHART_COLORS.length]
        ),
        borderWidth: 1,
        borderColor: "transparent",
      },
    ],
  };

  return (
    <div className="watchlist-container" style={{ padding: "16px" }}>
      <div
        style={{
          borderBottom: "1px solid var(--as-border)",
          paddingBottom: "12px",
          marginBottom: "14px",
        }}
      >
        <p
          style={{
            margin: "0 0 4px 0",
            fontSize: "0.7rem",
            fontWeight: 700,
            color: "var(--as-text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
          }}
        >
          Liquidity Pulse
        </p>
        <h4 style={{ margin: 0, fontSize: "0.98rem", color: "var(--as-text)" }}>
          {business?.name || "Business Terminal"}
        </h4>
        {lastLiveEvent && (
          <p
            style={{
              margin: "6px 0 0 0",
              fontSize: "0.72rem",
              color: "var(--as-positive)",
              fontWeight: 600,
            }}
          >
            Live sync: {lastLiveEvent.type}
          </p>
        )}
      </div>

      {loading && !ledgerSummary ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div className="as-skeleton" style={{ height: "54px" }} />
          <div className="as-skeleton" style={{ height: "28px" }} />
          <div className="as-skeleton" style={{ height: "28px" }} />
          <div className="as-skeleton" style={{ height: "28px" }} />
        </div>
      ) : cashPos ? (
        <>
          <div
            style={{
              padding: "12px",
              borderRadius: "8px",
              marginBottom: "14px",
              backgroundColor: cashPos.isBelowSafetyThreshold
                ? "var(--as-danger-bg)"
                : "var(--as-positive-bg)",
              border: `1px solid ${
                cashPos.isBelowSafetyThreshold
                  ? "var(--as-danger-border)"
                  : "var(--as-positive-border)"
              }`,
            }}
          >
            <p
              style={{
                margin: "0 0 4px 0",
                fontSize: "0.75rem",
                fontWeight: 700,
                color: cashPos.isBelowSafetyThreshold
                  ? "var(--as-danger)"
                  : "var(--as-positive)",
              }}
            >
              {cashPos.isBelowSafetyThreshold
                ? "Below Safety Threshold"
                : "Healthy Cash Buffer"}
            </p>
            <p
              className="as-num"
              style={{
                margin: 0,
                fontSize: "0.78rem",
                color: cashPos.isBelowSafetyThreshold
                  ? "var(--as-danger)"
                  : "var(--as-positive)",
              }}
            >
              Headroom: {formatMoney(cashPos.headroomPaise, currency)} (Floor{" "}
              {formatMoney(cashPos.safetyThresholdPaise, currency)})
            </p>
          </div>

          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: "0 0 18px 0",
              fontSize: "0.8rem",
            }}
          >
            <li
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid var(--as-border)",
              }}
            >
              <span style={{ color: "var(--as-text-subtle)" }}>Overdue Receivables</span>
              <strong
                className="as-num"
                style={{
                  color: ar?.overduePaise > 0 ? "var(--as-danger)" : "var(--as-text)",
                }}
              >
                {formatMoney(ar?.overduePaise || 0, currency)}
              </strong>
            </li>
            <li
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid var(--as-border)",
              }}
            >
              <span style={{ color: "var(--as-text-subtle)" }}>Supplier Bills Due</span>
              <strong className="as-num" style={{ color: "var(--as-text)" }}>
                {formatMoney(ap?.billsOutstandingPaise || 0, currency)}
              </strong>
            </li>
            <li
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid var(--as-border)",
              }}
            >
              <span style={{ color: "var(--as-text-subtle)" }}>Unpaid Expenses</span>
              <strong className="as-num" style={{ color: "var(--as-warning)" }}>
                {formatMoney(ap?.unpaidExpensesPaise || 0, currency)}
              </strong>
            </li>
            <li
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
              }}
            >
              <span style={{ color: "var(--as-text-subtle)" }}>Cash Inflows</span>
              <strong className="as-num" style={{ color: "var(--as-positive)" }}>
                {formatMoney(cashPos.cashInflowsPaise || 0, currency)}
              </strong>
            </li>
          </ul>
        </>
      ) : (
        <div
          style={{
            fontSize: "0.82rem",
            color: "var(--as-text-muted)",
            marginBottom: "14px",
          }}
        >
          Configure your opening balance in{" "}
          <Link to="/settings" style={{ color: "var(--as-accent-text)" }}>
            Settings
          </Link>
          .
        </div>
      )}

      <div>
        <p
          style={{
            margin: "0 0 10px 0",
            fontSize: "0.72rem",
            fontWeight: 700,
            color: "var(--as-text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          Expense Breakdown
        </p>
        {hasExpenses ? (
          <DoughnutChart data={chartData} />
        ) : (
          <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--as-text-muted)" }}>
            Record operating expenses to visualize category allocation.
          </p>
        )}
      </div>
    </div>
  );
};

export default WorkingCapitalSidebar;
