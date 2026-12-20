import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar } from "react-chartjs-2";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { useLedger } from "../context/LedgerContext";
import { useTheme } from "../context/ThemeContext";
import { formatDate, formatMoney } from "../utils/currency";
import { buildChartOptions } from "../utils/chartTheme";
import {
  KpiCard,
  primaryButtonStyle,
  secondaryButtonStyle,
} from "./shared/UiPrimitives";
import {
  AttentionFeedSkeleton,
  ChartSkeleton,
  KpiSkeletonGrid,
} from "./shared/Skeletons";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const SEVERITY_STYLES = {
  CRITICAL: {
    label: "Critical",
    bg: "var(--as-danger-bg)",
    color: "var(--as-danger)",
    border: "var(--as-danger-border)",
  },
  HIGH: {
    label: "Overdue",
    bg: "var(--as-danger-bg)",
    color: "var(--as-danger)",
    border: "var(--as-danger-border)",
  },
  MEDIUM: {
    label: "Due <= 7d",
    bg: "var(--as-warning-bg)",
    color: "var(--as-warning)",
    border: "var(--as-warning-border)",
  },
  INFO: {
    label: "Anomaly",
    bg: "var(--as-accent-soft)",
    color: "var(--as-accent-text)",
    border: "var(--as-border)",
  },
};

const Summary = () => {
  const { user, business, businessVersion } = useAuth();
  const {
    ledgerSummary,
    expenseCategories,
    loading,
    error,
    refreshLedger,
  } = useLedger();
  const { isDark } = useTheme();
  const currency = ledgerSummary?.currency || business?.currency || "INR";

  const dismissKey = business?.id
    ? `arthsphere_onboarding_dismissed_${business.id}`
    : null;
  const [checklistDismissed, setChecklistDismissed] = useState(() => {
    try {
      return dismissKey ? localStorage.getItem(dismissKey) === "true" : false;
    } catch (_) {
      return false;
    }
  });

  const [attentionItems, setAttentionItems] = useState([]);
  const [attentionLoading, setAttentionLoading] = useState(false);

  const loadAttentionFeed = useCallback(async () => {
    if (!business?.id) {
      setAttentionItems([]);
      return;
    }

    setAttentionLoading(true);
    try {
      const [invRes, billRes, expRes, anomRes] = await Promise.allSettled([
        apiClient.get("/api/invoices", { params: { status: "OVERDUE", limit: 4 } }),
        apiClient.get("/api/supplier-bills", { params: { limit: 10 } }),
        apiClient.get("/api/operating-expenses", {
          params: { status: "UNPAID", limit: 8 },
        }),
        apiClient.get("/api/forecast/anomalies"),
      ]);

      const items = [];
      const nowMs = Date.now();
      const sevenDaysMs = nowMs + 7 * 24 * 60 * 60 * 1000;

      if (invRes.status === "fulfilled") {
        const invoices =
          invRes.value?.data?.items || invRes.value?.data?.invoices || [];
        for (const inv of invoices.slice(0, 4)) {
          items.push({
            id: `inv-${inv._id}`,
            title: `${inv.invoiceNumber || "Invoice"} · ${inv.customer?.name || "Customer"}`,
            subtitle: "Overdue customer receivable",
            amountPaise: inv.outstandingAmountPaise ?? inv.totalAmountPaise ?? 0,
            dueDate: inv.dueDate,
            severity: "HIGH",
            to: "/invoices",
            actionLabel: "Collect",
          });
        }
      }

      if (billRes.status === "fulfilled") {
        const bills =
          billRes.value?.data?.items || billRes.value?.data?.supplierBills || [];
        for (const bill of bills) {
          if (
            !["RECEIVED", "PARTIALLY_PAID"].includes(bill.status) ||
            !(bill.outstandingAmountPaise > 0)
          ) {
            continue;
          }
          const dueMs = bill.dueDate ? new Date(bill.dueDate).getTime() : NaN;
          if (!Number.isFinite(dueMs)) continue;
          if (dueMs <= sevenDaysMs) {
            const isPastDue = dueMs < nowMs;
            items.push({
              id: `bill-${bill._id}`,
              title: `${bill.billNumber || "Supplier Bill"} · ${bill.supplier?.name || "Vendor"}`,
              subtitle: isPastDue ? "Overdue supplier bill" : "Supplier bill due within 7 days",
              amountPaise: bill.outstandingAmountPaise,
              dueDate: bill.dueDate,
              severity: isPastDue ? "HIGH" : "MEDIUM",
              to: "/bills",
              actionLabel: "Pay Bill",
            });
          }
        }
      }

      if (expRes.status === "fulfilled") {
        const expenses = expRes.value?.data?.items || [];
        for (const exp of expenses) {
          if (exp.status !== "UNPAID") continue;
          const dueMs = exp.dueDate
            ? new Date(exp.dueDate).getTime()
            : exp.expenseDate
              ? new Date(exp.expenseDate).getTime()
              : NaN;
          if (!Number.isFinite(dueMs) || dueMs > sevenDaysMs) continue;
          const isPastDue = Boolean(exp.isOverdue || dueMs < nowMs);
          items.push({
            id: `exp-${exp._id}`,
            title: exp.description || exp.category || "Operating Expense",
            subtitle: isPastDue ? "Overdue unpaid expense" : "Unpaid expense due within 7 days",
            amountPaise: exp.amount || 0,
            dueDate: exp.dueDate || exp.expenseDate,
            severity: isPastDue ? "HIGH" : "MEDIUM",
            to: "/expenses",
            actionLabel: "Settle",
          });
        }
      }

      if (anomRes.status === "fulfilled") {
        const anomalies = anomRes.value?.data?.anomalies || [];
        for (const anom of anomalies.slice(0, 2)) {
          items.push({
            id: `anom-${anom.id}`,
            title: anom.description || "Spend anomaly detected",
            subtitle: anom.reasons?.[0] || "Statistical outlier flagged by ML",
            amountPaise: anom.amountPaise || 0,
            dueDate: null,
            severity: "INFO",
            to: "/forecast",
            actionLabel: "Inspect",
          });
        }
      }

      // Rank CRITICAL/HIGH -> MEDIUM -> INFO, then earliest due date
      const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, INFO: 3 };
      items.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
      setAttentionItems(items.slice(0, 6));
    } catch (_) {
      setAttentionItems([]);
    } finally {
      setAttentionLoading(false);
    }
  }, [business?.id]);

  useEffect(() => {
    loadAttentionFeed();
  }, [loadAttentionFeed, businessVersion, ledgerSummary?.asOf]);

  const handleDismissChecklist = () => {
    setChecklistDismissed(true);
    try {
      if (dismissKey) localStorage.setItem(dismissKey, "true");
    } catch (_) {
      // ignore storage errors
    }
  };

  const cashPos = ledgerSummary?.cashPosition;
  const ar = ledgerSummary?.accountsReceivable;
  const ap = ledgerSummary?.accountsPayable;
  const gst = ledgerSummary?.gstSummary;

  const agingChartData = {
    labels: [
      "Current",
      "1-30 Days Overdue",
      "31-60 Days Overdue",
      "61+ Days Overdue",
    ],
    datasets: [
      {
        label: "Receivables (AR)",
        data: ar
          ? [
              ar.agingBuckets.currentPaise / 100,
              ar.agingBuckets.overdue1To30Paise / 100,
              ar.agingBuckets.overdue31To60Paise / 100,
              ar.agingBuckets.overdue61PlusPaise / 100,
            ]
          : [0, 0, 0, 0],
        backgroundColor: isDark
          ? "rgba(99, 102, 241, 0.82)"
          : "rgba(79, 70, 229, 0.82)",
        borderRadius: 6,
        borderSkipped: false,
      },
      {
        label: "Supplier Payables (AP)",
        data: ap
          ? [
              ap.agingBuckets.currentPaise / 100,
              ap.agingBuckets.overdue1To30Paise / 100,
              ap.agingBuckets.overdue31To60Paise / 100,
              ap.agingBuckets.overdue61PlusPaise / 100,
            ]
          : [0, 0, 0, 0],
        backgroundColor: isDark
          ? "rgba(6, 182, 212, 0.72)"
          : "rgba(239, 68, 68, 0.76)",
        borderRadius: 6,
        borderSkipped: false,
      },
    ],
  };

  const agingOptions = buildChartOptions({
    isDark,
    currency,
    title: `AR vs. AP Aging Analysis (${currency})`,
    beginAtZero: true,
  });

  const combinedAttention = [
    ...(cashPos?.isBelowSafetyThreshold
      ? [
          {
            id: "safety-floor-breach",
            title: "Cash below configured safety floor",
            subtitle: `Headroom ${formatMoney(cashPos.headroomPaise, currency)} vs floor ${formatMoney(cashPos.safetyThresholdPaise, currency)}`,
            amountPaise: cashPos.currentCashBalancePaise,
            dueDate: null,
            severity: "CRITICAL",
            to: "/forecast",
            actionLabel: "View Runway",
          },
        ]
      : []),
    ...attentionItems,
  ];

  return (
    <div className="as-page-container">
      {/* Header & Reporting Period */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          marginBottom: "20px",
        }}
      >
        <div>
          <h2
            style={{
              margin: "0 0 4px 0",
              color: "var(--as-text)",
              fontSize: "1.38rem",
              fontWeight: 700,
              letterSpacing: "-0.02em",
            }}
          >
            Hi, {user?.name ? user.name.split(" ")[0] : "Partner"} —{" "}
            {business?.name || "Command Center"}
          </h2>
          <p style={{ margin: 0, color: "var(--as-text-muted)", fontSize: "0.84rem" }}>
            Real-time integer-paise cash position, receivables aging, and payables exposure
            {ledgerSummary?.asOf ? ` · As of ${formatDate(ledgerSummary.asOf)}` : ""}
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Link
            to="/invoices"
            className="as-btn-secondary"
          >
            + New Invoice
          </Link>
          <Link
            to="/automation"
            className="as-btn-primary"
          >
            Import Bank CSV
          </Link>
          <button
            type="button"
            onClick={() => {
              refreshLedger();
              loadAttentionFeed();
            }}
            style={secondaryButtonStyle}
          >
            Refresh Ledger
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: "12px 14px",
            marginBottom: "16px",
            backgroundColor: "var(--as-danger-bg)",
            border: "1px solid var(--as-danger-border)",
            color: "var(--as-danger)",
            borderRadius: "8px",
            fontSize: "0.85rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <span>{error}</span>
          <Link to="/settings" style={{ ...primaryButtonStyle, textDecoration: "none" }}>
            Open Settings
          </Link>
        </div>
      )}

      {loading && !ledgerSummary ? (
        <>
          <KpiSkeletonGrid count={4} />
          <div className="as-summary-split" style={{ marginBottom: "20px" }}>
            <ChartSkeleton height="320px" />
            <AttentionFeedSkeleton rows={4} />
          </div>
        </>
      ) : ledgerSummary ? (
        <>
          {/* KPI Overview */}
          <div className="as-kpi-grid" style={{ marginBottom: "18px" }}>
            <KpiCard
              label="Current Cash Balance"
              value={formatMoney(cashPos.currentCashBalancePaise, currency)}
              subtext={`Opening: ${formatMoney(cashPos.openingCashBalancePaise, currency)}`}
              statusLabel={
                cashPos.isBelowSafetyThreshold
                  ? "Below safety floor"
                  : "Healthy liquidity"
              }
              tone={cashPos.isBelowSafetyThreshold ? "danger" : "positive"}
            />
            <KpiCard
              label={`Accounts Receivable (${ar.activeInvoiceCount})`}
              value={formatMoney(ar.outstandingPaise, currency)}
              subtext={`Overdue: ${formatMoney(ar.overduePaise, currency)}`}
              statusLabel={ar.overduePaise > 0 ? "Collection due" : "Current"}
              tone={ar.overduePaise > 0 ? "warning" : "accent"}
            />
            <KpiCard
              label="Total Payables (Bills + Expenses)"
              value={formatMoney(ap.totalPayablesPaise, currency)}
              subtext={`Bills: ${formatMoney(ap.billsOutstandingPaise, currency)} | Exp: ${formatMoney(ap.unpaidExpensesPaise, currency)}`}
              statusLabel={`${ap.activeBillCount || 0} active bills`}
              tone="warning"
            />
            <KpiCard
              label="Net GST Liability"
              value={formatMoney(gst.netGstPayablePaise, currency)}
              subtext={`Output: ${formatMoney(gst.outputGstPaise, currency)} | ITC: ${formatMoney(gst.inputTaxCreditPaise, currency)}`}
              statusLabel={gst.netGstPayablePaise > 0 ? "Payable" : "ITC surplus"}
              tone={gst.netGstPayablePaise > 0 ? "neutral" : "positive"}
            />
          </div>

          {/* Two-Column Financial Intelligence Layout */}
          <div className="as-summary-split" style={{ marginBottom: "20px" }}>
            {/* Left: AR/AP Aging Chart */}
            <div className="as-card" style={{ padding: "18px" }}>
              <Bar options={agingOptions} data={agingChartData} />
              <p
                style={{
                  margin: "10px 0 0 0",
                  fontSize: "0.73rem",
                  color: "var(--as-text-muted)",
                }}
              >
                Buckets reflect exact outstanding paise as of today (backend aggregates 61+ days overdue into a single bucket).
              </p>
            </div>

            {/* Right: Needs Attention Today Feed */}
            <section
              className="as-card"
              aria-label="Needs Attention Today"
              style={{
                padding: "18px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "12px",
                  }}
                >
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: "0.96rem",
                        fontWeight: 700,
                        color: "var(--as-text)",
                      }}
                    >
                      Needs Attention Today
                    </h3>
                    <p
                      style={{
                        margin: "2px 0 0 0",
                        fontSize: "0.75rem",
                        color: "var(--as-text-muted)",
                      }}
                    >
                      Overdue AR, bills due within 7 days, and flagged exceptions
                    </p>
                  </div>
                  <span
                    className="as-num"
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: "999px",
                      backgroundColor:
                        combinedAttention.length > 0
                          ? "var(--as-warning-bg)"
                          : "var(--as-positive-bg)",
                      color:
                        combinedAttention.length > 0
                          ? "var(--as-warning)"
                          : "var(--as-positive)",
                      border: `1px solid ${
                        combinedAttention.length > 0
                          ? "var(--as-warning-border)"
                          : "var(--as-positive-border)"
                      }`,
                    }}
                  >
                    {combinedAttention.length} items
                  </span>
                </div>

                {attentionLoading && combinedAttention.length === 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div className="as-skeleton" style={{ height: "54px" }} />
                    <div className="as-skeleton" style={{ height: "54px" }} />
                    <div className="as-skeleton" style={{ height: "54px" }} />
                  </div>
                ) : combinedAttention.length === 0 ? (
                  <div
                    style={{
                      padding: "22px 14px",
                      textAlign: "center",
                      borderRadius: "8px",
                      border: "1px dashed var(--as-border-strong)",
                      backgroundColor: "var(--as-surface-elevated)",
                    }}
                  >
                    <p
                      style={{
                        margin: "0 0 6px 0",
                        fontSize: "0.85rem",
                        fontWeight: 600,
                        color: "var(--as-positive)",
                      }}
                    >
                      All caught up across active ledgers
                    </p>
                    <p
                      style={{
                        margin: 0,
                        fontSize: "0.76rem",
                        color: "var(--as-text-muted)",
                      }}
                    >
                      No overdue receivables, near-term payables, or ML spend anomalies detected.
                    </p>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {combinedAttention.map((item) => {
                      const sev = SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.INFO;
                      return (
                        <Link key={item.id} to={item.to} className="as-attention-item">
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "6px",
                                marginBottom: "3px",
                                flexWrap: "wrap",
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "0.66rem",
                                  fontWeight: 700,
                                  padding: "1px 6px",
                                  borderRadius: "999px",
                                  backgroundColor: sev.bg,
                                  color: sev.color,
                                  border: `1px solid ${sev.border}`,
                                }}
                              >
                                {sev.label}
                              </span>
                              <span
                                style={{
                                  fontSize: "0.82rem",
                                  fontWeight: 600,
                                  color: "var(--as-text)",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {item.title}
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: "0.74rem",
                                color: "var(--as-text-muted)",
                              }}
                            >
                              {item.subtitle}
                              {item.dueDate ? ` · Due ${formatDate(item.dueDate)}` : ""}
                            </div>
                          </div>

                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div
                              className="as-num"
                              style={{
                                fontSize: "0.82rem",
                                fontWeight: 700,
                                color: "var(--as-text)",
                              }}
                            >
                              {formatMoney(item.amountPaise, currency)}
                            </div>
                            <div
                              style={{
                                fontSize: "0.71rem",
                                fontWeight: 600,
                                color: "var(--as-accent-text)",
                                marginTop: "2px",
                              }}
                            >
                              {item.actionLabel} →
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                style={{
                  marginTop: "12px",
                  paddingTop: "10px",
                  borderTop: "1px solid var(--as-border)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "0.75rem",
                  color: "var(--as-text-muted)",
                }}
              >
                <span>Need to reconcile bank credits?</span>
                <Link
                  to="/automation"
                  style={{
                    color: "var(--as-accent-text)",
                    fontWeight: 600,
                    textDecoration: "none",
                  }}
                >
                  Open Bank Sync →
                </Link>
              </div>
            </section>
          </div>

          {!checklistDismissed &&
            (() => {
              const checklistItems = [
                {
                  id: "cash",
                  label: "Configure opening cash & safety floor",
                  done: Boolean(
                    cashPos &&
                      (cashPos.openingCashBalancePaise !== 0 ||
                        cashPos.safetyThresholdPaise > 0)
                  ),
                  to: "/settings",
                },
                {
                  id: "gst",
                  label: "Add business GSTIN & UPI VPA for QR invoices",
                  done: Boolean(business?.gstin && business?.upiVpa),
                  to: "/settings",
                },
                {
                  id: "ar",
                  label: "Issue first customer invoice",
                  done: Boolean(
                    (ar?.activeInvoiceCount || 0) > 0 ||
                      (cashPos?.cashInflowsPaise || 0) > 0
                  ),
                  to: "/invoices",
                },
                {
                  id: "ap",
                  label: "Track supplier bills or operating expenses",
                  done: Boolean(
                    (ap?.totalPayablesPaise || 0) > 0 ||
                      (expenseCategories?.length || 0) > 0
                  ),
                  to: "/bills",
                },
              ];
              const completedCount = checklistItems.filter((item) => item.done).length;
              if (completedCount === checklistItems.length) return null;

              return (
                <div
                  className="as-card"
                  style={{
                    padding: "14px 16px",
                    marginBottom: "18px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      marginBottom: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong style={{ color: "var(--as-text)", fontSize: "0.9rem" }}>
                        Workspace Readiness ({completedCount}/{checklistItems.length}{" "}
                        complete)
                      </strong>
                      <span
                        style={{
                          color: "var(--as-text-muted)",
                          fontSize: "0.8rem",
                          marginLeft: "8px",
                        }}
                      >
                        Complete these steps for accurate GST &amp; 13-week runway
                        insights.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDismissChecklist}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--as-text-muted)",
                        fontSize: "0.78rem",
                        cursor: "pointer",
                        textDecoration: "underline",
                      }}
                    >
                      Dismiss
                    </button>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                      gap: "8px",
                    }}
                  >
                    {checklistItems.map((item) => (
                      <Link
                        key={item.id}
                        to={item.to}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "8px 10px",
                          borderRadius: "7px",
                          backgroundColor: item.done
                            ? "var(--as-positive-bg)"
                            : "var(--as-surface-elevated)",
                          border: `1px solid ${
                            item.done
                              ? "var(--as-positive-border)"
                              : "var(--as-border)"
                          }`,
                          color: item.done ? "var(--as-positive)" : "var(--as-text)",
                          textDecoration: "none",
                          fontSize: "0.8rem",
                          fontWeight: 500,
                        }}
                      >
                        <span>{item.done ? "✓" : "○"}</span>
                        <span>{item.label}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })()}

          {/* Quick Module Links */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <Link to="/invoices" style={{ ...primaryButtonStyle, textDecoration: "none" }}>
              Manage Invoices
            </Link>
            <Link to="/bills" style={{ ...secondaryButtonStyle, textDecoration: "none" }}>
              Manage Supplier Bills
            </Link>
            <Link to="/expenses" style={{ ...secondaryButtonStyle, textDecoration: "none" }}>
              Manage Expenses
            </Link>
            <Link to="/forecast" style={{ ...secondaryButtonStyle, textDecoration: "none" }}>
              13-Week Forecast
            </Link>
            <Link to="/settings" style={{ ...secondaryButtonStyle, textDecoration: "none" }}>
              Cash &amp; Team Settings
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
};

export default Summary;
