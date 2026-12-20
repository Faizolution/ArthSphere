import React, { useState, useEffect, useCallback } from "react";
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
import { useTheme } from "../context/ThemeContext";
import { formatMoney } from "../utils/currency";
import { buildChartOptions } from "../utils/chartTheme";
import {
  KpiCard,
  inputStyle,
  labelStyle,
  primaryButtonStyle,
  secondaryButtonStyle,
} from "./shared/UiPrimitives";
import { ChartSkeleton, KpiSkeletonGrid } from "./shared/Skeletons";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
);

function isoDaysAgo(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

const Reports = () => {
  const { business, businessVersion } = useAuth();
  const { isDark } = useTheme();
  const currency = business?.currency || "INR";

  const [fromDate, setFromDate] = useState(() => isoDaysAgo(90));
  const [toDate, setToDate] = useState(() => isoDaysAgo(0));
  const [activeTab, setActiveTab] = useState("pnl");

  const [pnl, setPnl] = useState(null);
  const [cashflow, setCashflow] = useState(null);
  const [gst, setGst] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { from: fromDate, to: toDate };
      const [pnlRes, cfRes, gstRes] = await Promise.all([
        apiClient.get("/api/reports/pnl", { params }),
        apiClient.get("/api/reports/cashflow", { params }),
        apiClient.get("/api/reports/gst-summary", { params }),
      ]);
      setPnl(pnlRes.data);
      setCashflow(cfRes.data);
      setGst(gstRes.data);
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          "Failed to generate financial reports."
      );
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadReports();
  }, [loadReports, businessVersion]);

  const handleExport = async (reportType, format) => {
    setExporting(true);
    setBanner("");
    setError("");
    try {
      const res = await apiClient.get("/api/reports/export", {
        params: { type: reportType, format, from: fromDate, to: toDate },
        responseType: "blob",
      });

      const blobUrl = window.URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `arthsphere-${reportType}-${fromDate}-to-${toDate}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
      setBanner(
        `Exported ${reportType.toUpperCase()} report (${format.toUpperCase()}).`
      );
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          `Failed to export ${format.toUpperCase()} report.`
      );
    } finally {
      setExporting(false);
    }
  };

  const monthlySeries = pnl?.monthlyBreakdown || [];
  const barChartData = {
    labels: monthlySeries.map((m) => m.month),
    datasets: [
      {
        label: "Billed Revenue",
        data: monthlySeries.map((m) => m.revenuePaise / 100),
        backgroundColor: isDark ? "rgba(99, 102, 241, 0.82)" : "rgba(79, 70, 229, 0.82)",
        borderRadius: 6,
      },
      {
        label: "Supplier Cost + OpEx",
        data: monthlySeries.map(
          (m) => (m.supplierCostPaise + m.operatingExpensePaise) / 100
        ),
        backgroundColor: "rgba(245, 158, 11, 0.8)",
        borderRadius: 6,
      },
      {
        label: "Net Operating Profit",
        data: monthlySeries.map((m) => m.netProfitPaise / 100),
        backgroundColor: "rgba(16, 185, 129, 0.8)",
        borderRadius: 6,
      },
    ],
  };

  const barChartOptions = buildChartOptions({
    isDark,
    currency,
    beginAtZero: true,
  });

  return (
    <div className="as-page-container">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
          marginBottom: "16px",
        }}
      >
        <div>
          <h2 style={{ margin: "0 0 4px 0", color: "var(--as-text)", fontSize: "1.35rem" }}>
            Financial Reports &amp; CA Exports
          </h2>
          <p style={{ margin: 0, color: "var(--as-text-muted)", fontSize: "0.85rem" }}>
            Accrual Profit &amp; Loss, Direct Cash Flow, GST Output vs. Input Tax Credit (ITC), and CSV/XLSX/PDF exports.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExport(activeTab, "csv")}
            style={secondaryButtonStyle}
          >
            Export CSV
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExport(activeTab, "xlsx")}
            style={secondaryButtonStyle}
          >
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExport(activeTab, "pdf")}
            style={primaryButtonStyle}
          >
            Export PDF
          </button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadReports();
        }}
        className="as-card"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "12px",
          alignItems: "end",
          padding: "14px",
          marginBottom: "18px",
        }}
      >
        <div>
          <label style={labelStyle}>From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            style={inputStyle}
          />
        </div>
        <div>
          <label style={labelStyle}>To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            style={inputStyle}
          />
        </div>
        <button type="submit" style={primaryButtonStyle}>
          Apply Range
        </button>
        <button
          type="button"
          onClick={() => handleExport("aging", "xlsx")}
          disabled={exporting}
          style={secondaryButtonStyle}
        >
          Export AR/AP Aging (.xlsx)
        </button>
      </form>

      {banner && (
        <div
          style={{
            padding: "10px 14px",
            marginBottom: "14px",
            backgroundColor: "#ECFDF5",
            border: "1px solid #A7F3D0",
            color: "#065F46",
            borderRadius: "6px",
            fontSize: "0.84rem",
          }}
        >
          {banner}
        </div>
      )}
      {error && (
        <div role="alert" style={{ color: "#991B1B", marginBottom: "14px" }}>
          {error}
        </div>
      )}

      {loading && !pnl ? (
        <>
          <KpiSkeletonGrid count={4} />
          <ChartSkeleton height="300px" />
        </>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "18px" }}>
            <KpiCard
              label="Billed Revenue (Excl. GST)"
              value={formatMoney(pnl?.billedRevenueNetPaise || 0, currency)}
              subtext={`${pnl?.counts?.invoices || 0} active invoices`}
              tone="neutral"
            />
            <KpiCard
              label="Net Operating Profit"
              value={formatMoney(pnl?.netOperatingProfitPaise || 0, currency)}
              subtext={`Margin: ${pnl?.profitMarginPct || 0}%`}
              tone={(pnl?.netOperatingProfitPaise || 0) >= 0 ? "positive" : "danger"}
            />
            <KpiCard
              label="Direct Net Cash Flow"
              value={formatMoney(cashflow?.netCashFlowPaise || 0, currency)}
              subtext={`In: ${formatMoney(cashflow?.totalInflowsPaise || 0, currency)}`}
              tone={(cashflow?.netCashFlowPaise || 0) >= 0 ? "positive" : "danger"}
            />
            <KpiCard
              label="Net GST Payable"
              value={formatMoney(gst?.netGstPayablePaise || 0, currency)}
              subtext={`ITC Credit: ${formatMoney(gst?.inputTaxCreditPaise || 0, currency)}`}
              tone="accent"
            />
          </div>

          {/* Report View Tabs */}
          <div style={{ display: "flex", gap: "8px", marginBottom: "14px" }}>
            {[
              { id: "pnl", label: "Profit & Loss" },
              { id: "cashflow", label: "Direct Cash Flow" },
              { id: "gst", label: "GST Output vs ITC" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={
                  activeTab === tab.id ? primaryButtonStyle : secondaryButtonStyle
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "pnl" && pnl && (
            <div className="as-card" style={{ padding: "18px" }}>
              <h3 style={{ margin: "0 0 12px 0", fontSize: "1rem", color: "var(--as-text)" }}>
                Monthly Profit &amp; Loss Comparison ({currency})
              </h3>
              {monthlySeries.length > 0 ? (
                <div style={{ marginBottom: "18px" }}>
                  <Bar
                    data={barChartData}
                    options={barChartOptions}
                  />
                </div>
              ) : (
                <p style={{ color: "var(--as-text-muted)", fontSize: "0.85rem" }}>
                  No monthly accrual transactions in this date range.
                </p>
              )}

              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem", color: "var(--as-text)" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--as-border)", textAlign: "left" }}>
                    <th style={{ padding: "8px" }}>Line Item</th>
                    <th style={{ padding: "8px", textAlign: "right" }}>Amount ({currency})</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Billed Revenue (Excl. GST)</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(pnl.billedRevenueNetPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Supplier Cost / COGS (Excl. GST)</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(pnl.supplierCostNetPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid var(--as-border)", fontWeight: 600 }}>
                    <td style={{ padding: "8px" }}>Gross Profit</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(pnl.grossProfitPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Operating Expenses</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(pnl.operatingExpensesPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ fontWeight: 700, backgroundColor: "var(--as-surface-elevated)" }}>
                    <td style={{ padding: "8px" }}>Net Operating Profit</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(pnl.netOperatingProfitPaise, currency)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "cashflow" && cashflow && (
            <div className="as-card" style={{ padding: "18px" }}>
              <h3 style={{ margin: "0 0 12px 0", fontSize: "1rem", color: "var(--as-text)" }}>
                Direct Cash-Flow Summary ({currency})
              </h3>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem", color: "var(--as-text)" }}>
                <tbody>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Customer Cash Receipts (Inflows)</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right", color: "var(--as-positive)" }}>
                      +{formatMoney(cashflow.totalInflowsPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Supplier Bill Payments (Outflows)</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right", color: "var(--as-danger)" }}>
                      -{formatMoney(cashflow.totalSupplierOutflowsPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Paid Operating Expenses (Outflows)</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right", color: "var(--as-danger)" }}>
                      -{formatMoney(cashflow.totalExpenseOutflowsPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ fontWeight: 700, backgroundColor: "var(--as-surface-elevated)" }}>
                    <td style={{ padding: "8px" }}>Net Period Cash Flow</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(cashflow.netCashFlowPaise, currency)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "gst" && gst && (
            <div className="as-card" style={{ padding: "18px" }}>
              <h3 style={{ margin: "0 0 12px 0", fontSize: "1rem", color: "var(--as-text)" }}>
                GST Output vs. Input Tax Credit (ITC) — {gst.gstin || "GSTIN Not Set"}
              </h3>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem", color: "var(--as-text)" }}>
                <tbody>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Output GST ({gst.salesDocuments?.length || 0} sales invoices)</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(gst.outputGstPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid var(--as-border)" }}>
                    <td style={{ padding: "8px" }}>Input Tax Credit ({gst.purchaseDocuments?.length || 0} supplier bills)</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {formatMoney(gst.inputTaxCreditPaise, currency)}
                    </td>
                  </tr>
                  <tr style={{ fontWeight: 700, backgroundColor: "var(--as-surface-elevated)" }}>
                    <td style={{ padding: "8px" }}>Net GST Payable / Carry Forward</td>
                    <td className="as-num" style={{ padding: "8px", textAlign: "right" }}>
                      {gst.netGstPayablePaise > 0
                        ? formatMoney(gst.netGstPayablePaise, currency)
                        : `ITC Credit ${formatMoney(gst.itcCarryForwardPaise, currency)}`}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Reports;
