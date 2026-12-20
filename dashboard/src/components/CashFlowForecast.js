import React, { useState, useEffect, useCallback } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import { Line } from "react-chartjs-2";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { formatMoney, majorToMinorUnits } from "../utils/currency";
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
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const CashFlowForecast = () => {
  const { business, businessVersion } = useAuth();
  const { isDark } = useTheme();
  const currency = business?.currency || "INR";

  const [forecast, setForecast] = useState(null);
  const [simResult, setSimResult] = useState(null);
  const [anomalies, setAnomalies] = useState([]);
  const [accuracy, setAccuracy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");

  // What-If Simulator Controls
  const [extraExpenseRupees, setExtraExpenseRupees] = useState("0");
  const [earlyDiscountPct, setEarlyDiscountPct] = useState("0");
  const [globalDelayDays, setGlobalDelayDays] = useState("0");
  const [simulating, setSimulating] = useState(false);

  const loadIntelligence = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [fcRes, anomRes, accRes] = await Promise.all([
        apiClient.get("/api/forecast/13-week"),
        apiClient.get("/api/forecast/anomalies"),
        apiClient.get("/api/forecast/accuracy"),
      ]);
      setForecast(fcRes.data);
      setAnomalies(anomRes.data?.anomalies || []);
      setAccuracy(accRes.data || null);
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          "Failed to compute 13-week cash flow forecast."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIntelligence();
  }, [loadIntelligence, businessVersion]);

  const handleRunSimulation = async (e) => {
    e.preventDefault();
    setSimulating(true);
    setError("");
    try {
      const extraPaise = majorToMinorUnits(extraExpenseRupees) || 0;
      const delayShift = Number(globalDelayDays) || 0;
      const invoiceDelayShifts = {};
      if (delayShift !== 0 && forecast?.deficitDrivers) {
        for (const d of forecast.deficitDrivers) {
          if (d.driverType === "DELAYED_RECEIVABLE" && d.entityId) {
            invoiceDelayShifts[d.entityId] = delayShift;
          }
        }
      }

      const res = await apiClient.post("/api/forecast/simulate", {
        simulation: {
          extraMonthlyExpensePaise: extraPaise,
          earlyPaymentDiscountPct: Number(earlyDiscountPct) || 0,
          invoiceDelayShifts,
        },
      });
      setSimResult(res.data);
    } catch (err) {
      setError(
        err.response?.data?.error?.message || "Failed to run What-If simulation."
      );
    } finally {
      setSimulating(false);
    }
  };

  const handleSaveSnapshot = async () => {
    setBanner("");
    try {
      await apiClient.post("/api/forecast/snapshots", {});
      setBanner("Forecast snapshot saved for closed-loop MAPE accuracy tracking.");
      const accRes = await apiClient.get("/api/forecast/accuracy");
      setAccuracy(accRes.data);
    } catch (err) {
      setError(
        err.response?.data?.error?.message || "Failed to save snapshot."
      );
    }
  };

  const activeData = simResult ? simResult.simulated : forecast;
  const weeks = activeData?.weeks || [];
  const safetyThresholdPaise = activeData?.safetyThresholdPaise || 0;

  const chartData = {
    labels: weeks.map((w) => `W${w.weekNumber} (${w.weekStart.slice(5)})`),
    datasets: [
      {
        label: "P90 Optimistic",
        data: weeks.map((w) => w.p90ClosingPaise / 100),
        borderColor: isDark ? "rgba(6, 182, 212, 0.72)" : "rgba(6, 182, 212, 0.85)",
        borderWidth: 1.5,
        borderDash: [4, 4],
        pointRadius: 2,
        fill: false,
        tension: 0.26,
      },
      {
        label: simResult ? "Simulated P50" : "P50 Expected",
        data: weeks.map((w) => w.p50ClosingPaise / 100),
        borderColor: isDark ? "#818CF8" : "#4F46E5",
        borderWidth: 3,
        pointRadius: weeks.map((w) =>
          w.p50ClosingPaise < safetyThresholdPaise ? 5.5 : 3
        ),
        pointBackgroundColor: weeks.map((w) =>
          w.p50ClosingPaise < safetyThresholdPaise
            ? "#EF4444"
            : isDark
              ? "#818CF8"
              : "#4F46E5"
        ),
        pointBorderColor: isDark ? "#111C2E" : "#FFFFFF",
        pointBorderWidth: 1.5,
        fill: false,
        tension: 0.26,
      },
      {
        label: "P10 Downside (Confidence Band)",
        data: weeks.map((w) => w.p10ClosingPaise / 100),
        borderColor: "rgba(245, 158, 11, 0.85)",
        backgroundColor: isDark
          ? "rgba(99, 102, 241, 0.18)"
          : "rgba(79, 70, 229, 0.12)",
        borderWidth: 1.5,
        borderDash: [4, 4],
        pointRadius: 2,
        fill: 0, // Shaded confidence fan between P10 and P90
        tension: 0.26,
      },
      {
        label: "Safety Cash Floor",
        data: weeks.map(() => safetyThresholdPaise / 100),
        borderColor: "#EF4444",
        borderWidth: 2,
        borderDash: [6, 4],
        pointRadius: 0,
        fill: false,
      },
      ...(simResult
        ? [
            {
              label: "Baseline P50",
              data: simResult.baseline.weeks.map((w) => w.p50ClosingPaise / 100),
              borderColor: isDark ? "#94A3B8" : "#64748B",
              borderDash: [3, 3],
              borderWidth: 1.75,
              pointRadius: 0,
              fill: false,
              tension: 0.26,
            },
          ]
        : []),
    ],
  };

  const chartOptions = buildChartOptions({
    isDark,
    currency,
    title: `13-Week P10 / P50 / P90 Cash Trajectory (${currency})`,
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
          marginBottom: "18px",
        }}
      >
        <div>
          <h2
            style={{
              margin: "0 0 4px 0",
              color: "var(--as-text)",
              fontSize: "1.35rem",
              fontWeight: 700,
              letterSpacing: "-0.02em",
            }}
          >
            13-Week Cash-Flow Intelligence &amp; ML Forecast
          </h2>
          <p style={{ margin: 0, color: "var(--as-text-muted)", fontSize: "0.85rem" }}>
            Hybrid accounting + Empirical-Bayes customer delay quantiles, deficit driver attribution, and anomaly detection.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button type="button" onClick={handleSaveSnapshot} style={secondaryButtonStyle}>
            Save Accuracy Snapshot
          </button>
          <button type="button" onClick={loadIntelligence} style={primaryButtonStyle}>
            Refresh Forecast
          </button>
        </div>
      </div>

      {banner && (
        <div
          style={{
            padding: "10px 14px",
            marginBottom: "14px",
            backgroundColor: "var(--as-positive-bg)",
            border: "1px solid var(--as-positive-border)",
            color: "var(--as-positive)",
            borderRadius: "8px",
            fontSize: "0.84rem",
          }}
        >
          {banner}
        </div>
      )}
      {error && (
        <div
          role="alert"
          style={{
            padding: "10px 14px",
            marginBottom: "14px",
            backgroundColor: "var(--as-danger-bg)",
            border: "1px solid var(--as-danger-border)",
            color: "var(--as-danger)",
            borderRadius: "8px",
            fontSize: "0.84rem",
          }}
        >
          {error}
        </div>
      )}

      {loading && !forecast ? (
        <>
          <KpiSkeletonGrid count={4} />
          <ChartSkeleton height="340px" />
        </>
      ) : activeData ? (
        <>
          <div className="as-kpi-grid" style={{ marginBottom: "18px" }}>
            <KpiCard
              label="Current Cash"
              value={formatMoney(activeData.currentCashBalancePaise, currency)}
              subtext={`Engine: ${activeData.engine}`}
              tone="neutral"
            />
            <KpiCard
              label="Min Projected P50"
              value={formatMoney(activeData.minProjectedP50Paise, currency)}
              subtext={`Floor: ${formatMoney(activeData.safetyThresholdPaise, currency)}`}
              statusLabel={
                activeData.deficitWeeks.length > 0 ? "Breach risk" : "Above floor"
              }
              tone={activeData.deficitWeeks.length > 0 ? "danger" : "positive"}
            />
            <KpiCard
              label="Deficit Weeks (P50)"
              value={
                activeData.deficitWeeks.length > 0
                  ? `Weeks ${activeData.deficitWeeks.join(", ")}`
                  : "None (13w Safe)"
              }
              subtext="Weeks below safety floor"
              tone={activeData.deficitWeeks.length > 0 ? "danger" : "positive"}
            />
            <KpiCard
              label="Backtest Accuracy (MAPE)"
              value={
                accuracy?.averageMapePct !== null &&
                accuracy?.averageMapePct !== undefined
                  ? `${accuracy.averageMapePct}% error`
                  : `${accuracy?.snapshotCount || 0} snapshots`
              }
              subtext="Closed-loop forecast tracking"
              tone="accent"
            />
          </div>

          {/* 13-Week Confidence Fan Chart */}
          <div className="as-card" style={{ padding: "18px", marginBottom: "20px" }}>
            <Line data={chartData} options={chartOptions} />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
                marginTop: "10px",
                fontSize: "0.74rem",
                color: "var(--as-text-muted)",
              }}
            >
              <span>
                Shaded band depicts the P10–P90 probabilistic confidence interval.
              </span>
              {activeData.deficitWeeks.length > 0 && (
                <span style={{ color: "var(--as-danger)", fontWeight: 600 }}>
                  Red markers indicate weeks below the {formatMoney(safetyThresholdPaise, currency)} safety floor.
                </span>
              )}
            </div>
          </div>

          {/* What-If Counterfactual Simulator */}
          <form
            onSubmit={handleRunSimulation}
            className="as-card"
            style={{
              padding: "18px",
              marginBottom: "20px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "12px",
              }}
            >
              <h3 style={{ margin: 0, fontSize: "1rem", color: "var(--as-text)" }}>
                Interactive &ldquo;What-If&rdquo; Cash Simulator
              </h3>
              {simResult && (
                <button
                  type="button"
                  onClick={() => setSimResult(null)}
                  style={secondaryButtonStyle}
                >
                  Clear Simulation
                </button>
              )}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div>
                <label style={labelStyle}>Extra Monthly Spend (₹)</label>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={extraExpenseRupees}
                  onChange={(e) => setExtraExpenseRupees(e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Early-Pay Discount (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="20"
                  value={earlyDiscountPct}
                  onChange={(e) => setEarlyDiscountPct(e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Shift Delayed AR (Days)</label>
                <input
                  type="number"
                  value={globalDelayDays}
                  onChange={(e) => setGlobalDelayDays(e.target.value)}
                  style={inputStyle}
                />
              </div>
              <button type="submit" disabled={simulating} style={primaryButtonStyle}>
                {simulating ? "Simulating..." : "Run Counterfactual"}
              </button>
            </div>

            {simResult && (
              <div
                style={{
                  marginTop: "12px",
                  padding: "10px 12px",
                  backgroundColor: "var(--as-accent-soft)",
                  border: "1px solid var(--as-border)",
                  borderRadius: "6px",
                  fontSize: "0.84rem",
                  color: "var(--as-accent-text)",
                }}
              >
                Min Cash Delta:{" "}
                <strong className="as-num">
                  {formatMoney(simResult.comparison.minCashDeltaPaise, currency)}
                </strong>{" "}
                | Deficit Weeks Eliminated:{" "}
                <strong>
                  {simResult.comparison.deficitWeeksEliminated.length > 0
                    ? simResult.comparison.deficitWeeksEliminated.join(", ")
                    : "None"}
                </strong>
              </div>
            )}
          </form>

          {/* Explainable Deficit Drivers & Anomaly Alerts */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "16px",
            }}
          >
            <div className="as-card" style={{ padding: "16px" }}>
              <h3 style={{ margin: "0 0 10px 0", fontSize: "0.95rem", color: "var(--as-text)" }}>
                Explainable Cash Drivers
              </h3>
              {(activeData.deficitDrivers || []).length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--as-text-muted)" }}>
                  No major outflow or delayed receivable risks detected.
                </p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.82rem", color: "var(--as-text)" }}>
                  {activeData.deficitDrivers.map((d, idx) => (
                    <li key={idx} style={{ marginBottom: "8px" }}>
                      <strong>{d.label}</strong> —{" "}
                      <span className="as-num">{formatMoney(d.impactPaise, currency)}</span>
                      <div style={{ color: "var(--as-text-muted)", fontSize: "0.76rem" }}>
                        {d.reason}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="as-card" style={{ padding: "16px" }}>
              <h3 style={{ margin: "0 0 10px 0", fontSize: "0.95rem", color: "var(--as-text)" }}>
                Anomaly &amp; Duplicate Alerts ({anomalies.length})
              </h3>
              {anomalies.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--as-positive)" }}>
                  No statistical outliers or duplicate spend alerts detected.
                </p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.82rem", color: "var(--as-text)" }}>
                  {anomalies.map((a) => (
                    <li key={a.id} style={{ marginBottom: "8px" }}>
                      <strong>[{a.severity}] {a.description}</strong> —{" "}
                      <span className="as-num">{formatMoney(a.amountPaise, currency)}</span>
                      <div style={{ color: "var(--as-danger)", fontSize: "0.76rem" }}>
                        {a.reasons.join("; ")}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};

export default CashFlowForecast;
