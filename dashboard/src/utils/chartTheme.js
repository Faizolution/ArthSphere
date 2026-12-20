import { formatCompactMoney, formatMoney } from "./currency";

/**
 * Unified Chart.js styling system for ArthSphere Light and Dark Terminal themes.
 */
export function buildChartOptions({
  isDark = false,
  currency = "INR",
  title = "",
  showLegend = true,
  beginAtZero = false,
  onClickPoint = null,
} = {}) {
  const textColor = isDark ? "#94A3B8" : "#64748B";
  const titleColor = isDark ? "#F8FAFC" : "#0F172A";
  const gridColor = isDark ? "#25344A" : "#F1F5F9";
  const legendColor = isDark ? "#CBD5E1" : "#334155";

  return {
    responsive: true,
    maintainAspectRatio: true,
    interaction: {
      mode: "index",
      intersect: false,
    },
    ...(onClickPoint ? { onClick: onClickPoint } : {}),
    plugins: {
      legend: {
        display: showLegend,
        position: "top",
        labels: {
          color: legendColor,
          usePointStyle: true,
          boxWidth: 8,
          boxHeight: 8,
          padding: 16,
          font: {
            family: "'Plus Jakarta Sans', sans-serif",
            size: 12,
            weight: "600",
          },
        },
      },
      title: {
        display: Boolean(title),
        text: title,
        align: "start",
        color: titleColor,
        padding: { bottom: 14 },
        font: {
          family: "'Plus Jakarta Sans', sans-serif",
          size: 14,
          weight: "700",
        },
      },
      tooltip: {
        backgroundColor: "#0F172A",
        titleColor: "#F8FAFC",
        bodyColor: "#E2E8F0",
        borderColor: isDark ? "#334766" : "#1E293B",
        borderWidth: 1,
        padding: 11,
        cornerRadius: 8,
        displayColors: true,
        titleFont: {
          family: "'Plus Jakarta Sans', sans-serif",
          size: 12,
          weight: "700",
        },
        bodyFont: {
          family: "'JetBrains Mono', monospace",
          size: 12,
        },
        callbacks: {
          label(context) {
            const label = context.dataset?.label || "";
            const val = context.parsed?.y;
            if (val === null || val === undefined || Number.isNaN(val)) {
              return label;
            }
            const formatted = formatMoney(Math.round(Number(val) * 100), currency);
            return `${label}: ${formatted}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        border: {
          color: gridColor,
        },
        ticks: {
          color: textColor,
          font: {
            family: "'Plus Jakarta Sans', sans-serif",
            size: 11,
            weight: "500",
          },
        },
      },
      y: {
        beginAtZero,
        border: {
          display: false,
          dash: [4, 4],
        },
        grid: {
          color: gridColor,
          tickBorderDash: [4, 4],
        },
        ticks: {
          color: textColor,
          font: {
            family: "'JetBrains Mono', monospace",
            size: 11,
          },
          callback(value) {
            return formatCompactMoney(Math.round(Number(value) * 100), currency);
          },
        },
      },
    },
  };
}
