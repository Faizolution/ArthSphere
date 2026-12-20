import React from "react";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { Doughnut } from "react-chartjs-2";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { formatMoney } from "../utils/currency";

ChartJS.register(ArcElement, Tooltip, Legend);

export function DoughnutChart({ data }) {
  const { isDark } = useTheme();
  const { business } = useAuth();
  const currency = business?.currency || "INR";

  const options = {
    responsive: true,
    cutout: "62%",
    plugins: {
      legend: {
        position: "bottom",
        labels: {
          color: isDark ? "#CBD5E1" : "#475569",
          usePointStyle: true,
          boxWidth: 8,
          padding: 12,
          font: {
            family: "'Plus Jakarta Sans', sans-serif",
            size: 11,
          },
        },
      },
      tooltip: {
        backgroundColor: "#0F172A",
        titleColor: "#F8FAFC",
        bodyColor: "#E2E8F0",
        padding: 10,
        cornerRadius: 8,
        callbacks: {
          label(ctx) {
            const val = Number(ctx.parsed || 0);
            return `${ctx.label}: ${formatMoney(Math.round(val * 100), currency)}`;
          },
        },
      },
    },
  };

  return <Doughnut data={data} options={options} />;
}
