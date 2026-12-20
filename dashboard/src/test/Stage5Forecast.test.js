import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("react-chartjs-2", () => ({
  Line: ({ data }) => (
    <div data-testid="forecast-line-chart">
      {data?.labels?.join(",")}
    </div>
  ),
  Bar: () => <div data-testid="bar-chart" />,
  Doughnut: () => <div data-testid="doughnut-chart" />,
}));

jest.mock("../api/apiClient", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    business: {
      id: "biz-s5-1",
      name: "Nair Logistics",
      currency: "INR",
      role: "OWNER",
    },
    businessVersion: 1,
  }),
}));

jest.mock("../context/LedgerContext", () => ({
  useLedger: () => ({
    refreshLedger: jest.fn(),
  }),
}));

import apiClient from "../api/apiClient";
import CashFlowForecast from "../components/CashFlowForecast";
import Expenses from "../components/Expenses";

describe("Stage 5: CashFlowForecast & Expenses AI Auto-Categorize", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders 13-week forecast, anomaly alerts, deficit drivers, and runs What-If simulation", async () => {
    const sampleWeeks = Array.from({ length: 13 }, (_, idx) => ({
      weekNumber: idx + 1,
      weekStart: `2026-12-${String(idx + 1).padStart(2, "0")}`,
      weekEnd: `2026-12-${String(idx + 7).padStart(2, "0")}`,
      p10ClosingPaise: 3000000,
      p50ClosingPaise: idx === 1 ? 2500000 : 4500000,
      p90ClosingPaise: 6000000,
    }));

    const forecastPayload = {
      engine: "python-ml-service",
      currentCashBalancePaise: 6000000,
      safetyThresholdPaise: 5000000,
      minProjectedP50Paise: 2500000,
      deficitWeeks: [2],
      weeks: sampleWeeks,
      deficitDrivers: [
        {
          driverType: "DELAYED_RECEIVABLE",
          entityId: "inv-1",
          label: "INV-001 (SlowPayer Wholesale)",
          impactPaise: 2950000,
          reason: "Predicted +14d collection delay",
        },
      ],
    };

    apiClient.get.mockImplementation((url) => {
      if (url === "/api/forecast/13-week") return Promise.resolve({ data: forecastPayload });
      if (url === "/api/forecast/anomalies") {
        return Promise.resolve({
          data: {
            anomalyCount: 1,
            anomalies: [
              {
                id: "exp-anom-1",
                severity: "HIGH",
                description: "Sudden Emergency Generator Repair",
                amountPaise: 4500000,
                reasons: ["Statistical spend outlier above typical baseline"],
              },
            ],
          },
        });
      }
      if (url === "/api/forecast/accuracy") {
        return Promise.resolve({ data: { snapshotCount: 1, averageMapePct: 3.4, snapshots: [] } });
      }
      return Promise.resolve({ data: {} });
    });

    apiClient.post.mockImplementation((url) => {
      if (url === "/api/forecast/simulate") {
        return Promise.resolve({
          data: {
            baseline: forecastPayload,
            simulated: { ...forecastPayload, minProjectedP50Paise: 5500000, deficitWeeks: [] },
            comparison: {
              minCashDeltaPaise: 3000000,
              deficitWeeksEliminated: [2],
              deficitWeeksAdded: [],
            },
          },
        });
      }
      if (url === "/api/forecast/snapshots") {
        return Promise.resolve({ data: { snapshot: { _id: "snap-1" } } });
      }
      return Promise.resolve({ data: {} });
    });

    render(<CashFlowForecast />);

    await waitFor(() => {
      expect(screen.getByTestId("forecast-line-chart")).toBeInTheDocument();
    });

    expect(screen.getByText(/Weeks 2/i)).toBeInTheDocument();
    expect(screen.getByText(/INV-001 \(SlowPayer Wholesale\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Sudden Emergency Generator Repair/i)).toBeInTheDocument();
    expect(screen.getByText(/3.4% error/i)).toBeInTheDocument();

    const inputs = screen.getAllByRole("spinbutton");
    fireEvent.change(inputs[0], { target: { value: "5000" } });
    fireEvent.click(screen.getByRole("button", { name: /Run Counterfactual/i }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        "/api/forecast/simulate",
        expect.objectContaining({
          simulation: expect.objectContaining({
            extraMonthlyExpensePaise: 500000,
          }),
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Deficit Weeks Eliminated:/i)).toBeInTheDocument();
    });
  });

  it("auto-categorizes operating expense description via AI endpoint", async () => {
    apiClient.get.mockResolvedValue({
      data: {
        items: [],
        summary: {
          totalAmountPaise: 0,
          unpaidCount: 0,
          paidCount: 0,
        },
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      },
    });
    apiClient.post.mockResolvedValue({
      data: { suggestedCategory: "UTILITIES", confidence: 0.92 },
    });

    render(<Expenses />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /\+ Add Expense/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /\+ Add Expense/i }));

    const descInput = screen.getByPlaceholderText(/Warehouse Rent December/i);
    fireEvent.change(descInput, { target: { value: "Monthly Fiber Broadband Bill" } });
    fireEvent.click(screen.getByRole("button", { name: /Auto-Categorize \(AI\)/i }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith("/api/forecast/suggest-category", {
        description: "Monthly Fiber Broadband Bill",
      });
    });

    await waitFor(() => {
      const selects = screen.getAllByRole("combobox");
      expect(selects.some((sel) => sel.value === "UTILITIES")).toBe(true);
    });
  });
});
