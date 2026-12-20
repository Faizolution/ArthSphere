import React from "react";

export const KpiSkeletonGrid = ({ count = 4 }) => (
  <div className="as-kpi-grid" style={{ marginBottom: "18px" }} aria-busy="true" aria-label="Loading metrics">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="as-card"
        style={{
          padding: "16px",
          borderTop: "3px solid var(--as-border)",
        }}
      >
        <div className="as-skeleton" style={{ width: "45%", height: "12px", marginBottom: "12px" }} />
        <div className="as-skeleton" style={{ width: "70%", height: "24px", marginBottom: "10px" }} />
        <div className="as-skeleton" style={{ width: "58%", height: "11px" }} />
      </div>
    ))}
  </div>
);

export const ChartSkeleton = ({ height = "290px" }) => (
  <div
    className="as-card"
    style={{ padding: "18px", height, display: "flex", flexDirection: "column", justifyContent: "space-between" }}
    aria-busy="true"
    aria-label="Loading chart"
  >
    <div className="as-skeleton" style={{ width: "36%", height: "16px" }} />
    <div className="as-skeleton" style={{ width: "100%", height: "75%" }} />
    <div className="as-skeleton" style={{ width: "60%", height: "12px" }} />
  </div>
);

export const AttentionFeedSkeleton = ({ rows = 4 }) => (
  <div
    className="as-card"
    style={{ padding: "18px", display: "flex", flexDirection: "column", gap: "10px" }}
    aria-busy="true"
    aria-label="Loading attention feed"
  >
    <div className="as-skeleton" style={{ width: "48%", height: "16px", marginBottom: "4px" }} />
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        style={{
          padding: "10px",
          borderRadius: "8px",
          border: "1px solid var(--as-border)",
        }}
      >
        <div className="as-skeleton" style={{ width: "75%", height: "13px", marginBottom: "8px" }} />
        <div className="as-skeleton" style={{ width: "45%", height: "11px" }} />
      </div>
    ))}
  </div>
);

export const TableSkeleton = ({ rows = 5 }) => (
  <div
    className="as-card"
    style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}
    aria-busy="true"
    aria-label="Loading table rows"
  >
    <div className="as-skeleton" style={{ width: "100%", height: "28px" }} />
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="as-skeleton" style={{ width: "100%", height: "34px" }} />
    ))}
  </div>
);
