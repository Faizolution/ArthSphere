import React, { useMemo, useState } from "react";
import {
  HERO_DEMO_CONFIG,
  formatINRCompact,
  formatINRShort,
  runHeroCashSimulation,
} from "../../utils/heroSimulation";

function HeroFinancialSandbox() {
  const [paymentDelayDays, setPaymentDelayDays] = useState(5);
  const [extraMonthlyExpense, setExtraMonthlyExpense] = useState(0);
  const [activeWeekIdx, setActiveWeekIdx] = useState(12);

  const sim = useMemo(
    () =>
      runHeroCashSimulation({
        paymentDelayDays,
        extraMonthlyExpenseRupees: extraMonthlyExpense,
      }),
    [paymentDelayDays, extraMonthlyExpense]
  );

  // Build SVG chart coordinates (viewBox 440 x 156)
  const chart = useMemo(() => {
    const width = 440;
    const height = 156;
    const padLeft = 44;
    const padRight = 14;
    const padTop = 14;
    const padBottom = 24;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const allValues = [
      sim.safetyFloorPaise,
      0,
      ...sim.weeks.flatMap((w) => [w.p10Paise, w.p50Paise, w.p90Paise]),
    ];
    const minVal = Math.min(...allValues);
    const maxVal = Math.max(...allValues);
    const span = Math.max(1, maxVal - minVal);

    const toX = (idx) => padLeft + (idx / 12) * plotW;
    const toY = (paise) =>
      padTop + plotH - ((paise - minVal) / span) * plotH;

    const p50Points = sim.weeks.map((w, idx) => ({
      x: toX(idx),
      y: toY(w.p50Paise),
      w,
    }));
    const p90Points = sim.weeks.map((w, idx) => ({
      x: toX(idx),
      y: toY(w.p90Paise),
    }));
    const p10Points = sim.weeks.map((w, idx) => ({
      x: toX(idx),
      y: toY(w.p10Paise),
    }));

    const toPath = (pts) =>
      pts
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ");

    const bandPath = [
      ...p90Points.map(
        (p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`
      ),
      ...p10Points
        .slice()
        .reverse()
        .map((p) => `L${p.x.toFixed(1)},${p.y.toFixed(1)}`),
      "Z",
    ].join(" ");

    const areaP50Path = [
      toPath(p50Points),
      `L${p50Points[p50Points.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`,
      `L${p50Points[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`,
      "Z",
    ].join(" ");

    const floorY = toY(sim.safetyFloorPaise);

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      plotH,
      p50Path: toPath(p50Points),
      p90Path: toPath(p90Points),
      p10Path: toPath(p10Points),
      bandPath,
      areaP50Path,
      p50Points,
      floorY,
      maxVal,
      minVal,
    };
  }, [sim]);

  const focusedWeek = sim.weeks[activeWeekIdx] || sim.weeks[sim.weeks.length - 1];

  const handleReset = () => {
    setPaymentDelayDays(5);
    setExtraMonthlyExpense(0);
    setActiveWeekIdx(12);
  };

  return (
    <section
      className="as-sandbox-shell"
      aria-label="Live Cash Flow Simulation"
    >
      {/* Top Bar */}
      <div className="as-sandbox-header">
        <div className="as-sandbox-title">
          <span className="as-live-pulse" aria-hidden="true" />
          <span>Live Cash Flow Simulation</span>
        </div>
        <div className="d-flex align-items-center gap-2">
          <span className="as-ai-pill">
            <i className="fa fa-bolt" aria-hidden="true" />
            AI-Powered Forecast
          </span>
        </div>
      </div>

      <div className="as-sandbox-body">
        {/* Status & Safety Floor Bar */}
        <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <div>
            <span
              className="text-uppercase fw-semibold"
              style={{
                fontSize: "0.68rem",
                letterSpacing: "0.05em",
                color: "#64748B",
              }}
            >
              Simulated Demo Data · 64-bit Paise Ledger
            </span>
          </div>
          <span
            data-testid="safety-floor-indicator"
            className={`as-floor-pill ${sim.safetyStatus}`}
          >
            <i
              className={`fa ${
                sim.safetyStatus === "healthy"
                  ? "fa-shield"
                  : sim.safetyStatus === "caution"
                    ? "fa-exclamation-triangle"
                    : "fa-exclamation-circle"
              }`}
              aria-hidden="true"
            />
            {sim.safetyLabel}
          </span>
        </div>

        {/* KPI Summary Tiles */}
        <div className="as-kpi-grid mb-3">
          <div className="as-kpi-tile">
            <div className="as-kpi-label">Projected Cash (W13)</div>
            <div
              className="as-kpi-value as-num"
              data-testid="projected-cash-value"
              style={{
                color:
                  sim.projectedP50Paise < sim.safetyFloorPaise
                    ? "#B91C1C"
                    : "#0F172A",
              }}
            >
              {formatINRCompact(sim.projectedP50Paise)}
            </div>
            <div className="as-kpi-sub as-num">
              Opening {formatINRShort(sim.openingCashPaise)}
            </div>
          </div>

          <div className="as-kpi-tile">
            <div className="as-kpi-label">13-Week Runway</div>
            <div
              className="as-kpi-value as-num"
              data-testid="runway-value"
              style={{
                color: sim.firstFloorBreachWeek ? "#B45309" : "#047857",
              }}
            >
              {sim.runwayWeeksText}
            </div>
            <div className="as-kpi-sub as-num">
              Floor {formatINRShort(sim.safetyFloorPaise)}
            </div>
          </div>

          <div className="as-kpi-tile">
            <div className="as-kpi-label">Safety Headroom</div>
            <div
              className="as-kpi-value as-num"
              style={{
                color: sim.headroomPaise >= 0 ? "#4F46E5" : "#B91C1C",
              }}
            >
              {sim.headroomPaise >= 0 ? "+" : ""}
              {formatINRShort(sim.headroomPaise)}
            </div>
            <div className="as-kpi-sub">P50 vs safety floor</div>
          </div>
        </div>

        {/* Interactive SVG Forecast Fan Chart */}
        <div
          className="rounded-3 p-2 mb-3"
          style={{
            backgroundColor: "#F8FAFC",
            border: "1px solid #E2E8F0",
          }}
        >
          <div className="d-flex justify-content-between align-items-center px-1 mb-1 flex-wrap gap-1">
            <span
              className="fw-semibold"
              style={{ fontSize: "0.73rem", color: "#334155" }}
            >
              13-Week Probabilistic Fan ({focusedWeek.label})
            </span>
            <span
              className="as-num"
              style={{ fontSize: "0.71rem", color: "#475569" }}
            >
              P10 {formatINRShort(focusedWeek.p10Paise)} ·{" "}
              <strong style={{ color: "#4F46E5" }}>
                P50 {formatINRShort(focusedWeek.p50Paise)}
              </strong>{" "}
              · P90 {formatINRShort(focusedWeek.p90Paise)}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            className="w-100"
            style={{ height: "auto", display: "block", overflow: "visible" }}
            role="img"
            aria-label="13-week P10, P50, and P90 cash runway forecast chart"
          >
            <defs>
              <linearGradient id="asP50AreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Y-axis bounds */}
            <text
              x={4}
              y={chart.padTop + 6}
              fontSize="9"
              fill="#64748B"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatINRShort(chart.maxVal)}
            </text>
            <text
              x={4}
              y={chart.padTop + chart.plotH}
              fontSize="9"
              fill="#64748B"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatINRShort(chart.minVal)}
            </text>

            {/* Safety Floor Reference Line */}
            <line
              x1={chart.padLeft}
              y1={chart.floorY}
              x2={chart.width - chart.padRight}
              y2={chart.floorY}
              stroke="#F59E0B"
              strokeWidth="1.25"
              strokeDasharray="4 3"
            />
            <text
              x={chart.width - chart.padRight}
              y={Math.max(10, chart.floorY - 4)}
              textAnchor="end"
              fontSize="8.5"
              fontWeight="600"
              fill="#B45309"
              fontFamily="JetBrains Mono, monospace"
            >
              Floor {formatINRShort(sim.safetyFloorPaise)}
            </text>

            {/* P10-P90 Confidence Band */}
            <path d={chart.bandPath} fill="rgba(79, 70, 229, 0.1)" />
            <path d={chart.areaP50Path} fill="url(#asP50AreaGrad)" />

            {/* P90 & P10 Boundaries */}
            <path
              d={chart.p90Path}
              fill="none"
              stroke="#06B6D4"
              strokeWidth="1.35"
              strokeDasharray="3 3"
            />
            <path
              d={chart.p10Path}
              fill="none"
              stroke="#EF4444"
              strokeWidth="1.35"
              strokeDasharray="3 3"
              strokeOpacity="0.75"
            />

            {/* P50 Expected Curve */}
            <path
              d={chart.p50Path}
              fill="none"
              stroke="#4F46E5"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Interactive Week Points */}
            {chart.p50Points.map((pt, idx) => {
              const isSelected = idx === activeWeekIdx;
              return (
                <g
                  key={pt.w.label}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setActiveWeekIdx(idx)}
                  onClick={() => setActiveWeekIdx(idx)}
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={10}
                    fill="transparent"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 4.5 : 2.5}
                    fill={isSelected ? "#0F172A" : "#4F46E5"}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                </g>
              );
            })}

            {/* X-axis week ticks */}
            {[0, 3, 6, 9, 12].map((idx) => (
              <text
                key={idx}
                x={chart.p50Points[idx].x}
                y={chart.height - 5}
                textAnchor="middle"
                fontSize="9"
                fill={activeWeekIdx === idx ? "#0F172A" : "#64748B"}
                fontWeight={activeWeekIdx === idx ? "700" : "500"}
                fontFamily="JetBrains Mono, monospace"
              >
                W{idx + 1}
              </text>
            ))}
          </svg>
        </div>

        {/* P10 / P50 / P90 Scenario Strip */}
        <div className="as-scenario-row mb-3">
          <div className="as-scenario-chip">
            <div className="text-muted" style={{ fontSize: "0.66rem", fontWeight: 600 }}>
              P10 DOWNSIDE
            </div>
            <div
              className="as-num fw-bold"
              data-testid="scenario-p10"
              style={{ fontSize: "0.82rem", color: "#B91C1C" }}
            >
              {formatINRCompact(sim.projectedP10Paise)}
            </div>
          </div>
          <div
            className="as-scenario-chip"
            style={{
              backgroundColor: "rgba(79, 70, 229, 0.06)",
              borderColor: "rgba(79, 70, 229, 0.25)",
            }}
          >
            <div style={{ fontSize: "0.66rem", fontWeight: 700, color: "#4F46E5" }}>
              P50 EXPECTED
            </div>
            <div
              className="as-num fw-bold"
              data-testid="scenario-p50"
              style={{ fontSize: "0.82rem", color: "#0F172A" }}
            >
              {formatINRCompact(sim.projectedP50Paise)}
            </div>
          </div>
          <div className="as-scenario-chip">
            <div className="text-muted" style={{ fontSize: "0.66rem", fontWeight: 600 }}>
              P90 OPTIMISTIC
            </div>
            <div
              className="as-num fw-bold"
              data-testid="scenario-p90"
              style={{ fontSize: "0.82rem", color: "#047857" }}
            >
              {formatINRCompact(sim.projectedP90Paise)}
            </div>
          </div>
        </div>

        {/* Interactive What-If Controls */}
        <div
          className="rounded-3 p-3"
          style={{
            backgroundColor: "#F8FAFC",
            border: "1px solid #E2E8F0",
          }}
        >
          <div className="d-flex justify-content-between align-items-center mb-2">
            <span className="fw-semibold" style={{ fontSize: "0.76rem", color: "#0F172A" }}>
              What-If Stress Controls
            </span>
            {(paymentDelayDays !== 5 || extraMonthlyExpense !== 0) && (
              <button
                type="button"
                onClick={handleReset}
                className="btn btn-link btn-sm p-0 text-decoration-none"
                style={{ fontSize: "0.74rem", color: "#4F46E5", fontWeight: 600 }}
              >
                Reset demo
              </button>
            )}
          </div>

          <div className="mb-2">
            <div className="d-flex justify-content-between align-items-center mb-1">
              <label
                htmlFor="hero-delay-slider"
                style={{ fontSize: "0.75rem", color: "#334155", fontWeight: 500 }}
              >
                Customer Payment Delay
              </label>
              <span
                className="as-num fw-bold"
                style={{ fontSize: "0.76rem", color: "#4F46E5" }}
              >
                +{paymentDelayDays} days
              </span>
            </div>
            <input
              id="hero-delay-slider"
              type="range"
              min={0}
              max={HERO_DEMO_CONFIG.maxDelayDays}
              step={1}
              value={paymentDelayDays}
              onChange={(e) => setPaymentDelayDays(Number(e.target.value))}
              className="as-range"
              aria-label="Customer payment delay in days"
            />
          </div>

          <div>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <label
                htmlFor="hero-expense-slider"
                style={{ fontSize: "0.75rem", color: "#334155", fontWeight: 500 }}
              >
                Added Monthly Operating Expense
              </label>
              <span
                className="as-num fw-bold"
                style={{ fontSize: "0.76rem", color: "#0F172A" }}
              >
                ₹{extraMonthlyExpense.toLocaleString("en-IN")}/mo
              </span>
            </div>
            <input
              id="hero-expense-slider"
              type="range"
              min={0}
              max={HERO_DEMO_CONFIG.maxExtraMonthlyExpenseRupees}
              step={10000}
              value={extraMonthlyExpense}
              onChange={(e) => setExtraMonthlyExpense(Number(e.target.value))}
              className="as-range"
              aria-label="Added monthly operating expense in rupees"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export default HeroFinancialSandbox;
