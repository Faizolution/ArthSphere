import React from "react";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("react-chartjs-2", () => ({
  Bar: ({ data }) => (
    <div data-testid="pnl-bar-chart">
      {data?.labels?.join(",")}
    </div>
  ),
  Doughnut: () => <div data-testid="doughnut-chart" />,
  Line: () => <div data-testid="line-chart" />,
}));

jest.mock("../api/apiClient", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    business: {
      id: "biz-s6-1",
      name: "Kulkarni Enterprises",
      currency: "INR",
      role: "OWNER",
    },
    businessVersion: 1,
  }),
}));

import apiClient from "../api/apiClient";
import Reports from "../components/Reports";
import Menu from "../components/Menu";
import Dashboard from "../components/Dashboard";
import AutomationAndReconciliation from "../components/AutomationAndReconciliation";

describe("Stage 6: Reports & Exports UI", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.URL.createObjectURL = jest.fn(() => "blob:mock-url");
    window.URL.revokeObjectURL = jest.fn();
  });

  it("renders P&L, Cash Flow, and GST ITC KPIs, switches tabs, and triggers XLSX export", async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === "/api/reports/pnl") {
        return Promise.resolve({
          data: {
            currency: "INR",
            counts: { invoices: 2, supplierBills: 1, operatingExpenses: 1 },
            billedRevenueNetPaise: 1000000,
            supplierCostNetPaise: 400000,
            grossProfitPaise: 600000,
            operatingExpensesPaise: 100000,
            netOperatingProfitPaise: 500000,
            profitMarginPct: 50,
            monthlyBreakdown: [
              {
                month: "2026-11",
                revenuePaise: 1000000,
                supplierCostPaise: 400000,
                operatingExpensePaise: 100000,
                netProfitPaise: 500000,
              },
            ],
          },
        });
      }
      if (url === "/api/reports/cashflow") {
        return Promise.resolve({
          data: {
            currency: "INR",
            totalInflowsPaise: 600000,
            totalSupplierOutflowsPaise: 472000,
            totalExpenseOutflowsPaise: 100000,
            netCashFlowPaise: 28000,
          },
        });
      }
      if (url === "/api/reports/gst-summary") {
        return Promise.resolve({
          data: {
            gstin: "27AABCK1111F1Z1",
            outputGstPaise: 180000,
            inputTaxCreditPaise: 72000,
            netGstPayablePaise: 108000,
            itcCarryForwardPaise: 0,
            salesDocuments: [{}],
            purchaseDocuments: [{}],
          },
        });
      }
      if (url === "/api/reports/export") {
        return Promise.resolve({
          data: new Blob(["mock"], { type: "application/octet-stream" }),
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<Reports />);

    await waitFor(() => {
      expect(screen.getByTestId("pnl-bar-chart")).toBeInTheDocument();
    });

    expect(screen.getByText(/Margin: 50%/i)).toBeInTheDocument();
    expect(screen.getByText(/₹1,080.00/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Direct Cash Flow$/i }));
    expect(screen.getByText(/Customer Cash Receipts \(Inflows\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^GST Output vs ITC$/i }));
    expect(screen.getByText(/27AABCK1111F1Z1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Export Excel \(\.xlsx\)/i }));
    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith(
        "/api/reports/export",
        expect.objectContaining({
          params: expect.objectContaining({ type: "gst", format: "xlsx" }),
          responseType: "blob",
        })
      );
    });
  });

  it("opens grouped navbar dropdowns cleanly and toggles the side-rail circle", async () => {
    apiClient.get.mockResolvedValue({ data: {} });

    render(
      <MemoryRouter initialEntries={["/forecast"]}>
        <Menu />
        <Dashboard />
      </MemoryRouter>
    );

    const intelBtn = screen.getByRole("button", { name: /Intelligence/i });
    expect(intelBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(intelBtn);
    expect(intelBtn).toHaveAttribute("aria-expanded", "true");

    const toggleCircle = screen.getByRole("button", {
      name: /Collapse liquidity sidebar/i,
    });
    expect(toggleCircle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggleCircle);
    expect(
      screen.getByRole("button", { name: /Expand liquidity sidebar/i })
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("initiates Setu Account Aggregator consent and fetches bank transactions into reconciliation", async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === "/api/open-banking/consents") {
        return Promise.resolve({
          data: {
            provider: {
              configured: false,
              mode: "sandbox-simulated",
              missingKeys: ["SETU_CLIENT_ID"],
            },
            items: [
              {
                _id: "aa-1",
                vua: "9876543210@onemoney",
                mode: "sandbox-simulated",
                status: "ACTIVE",
                syncedTxnCount: 0,
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { items: [] } });
    });

    apiClient.post.mockResolvedValue({
      data: {
        mode: "sandbox-simulated",
        transactions: [{ rowIndex: 0 }],
        reconciliationPreview: {
          batchId: "aa-batch-1",
          rowCount: 1,
          matchedCount: 1,
          proposals: [
            {
              rowIndex: 0,
              date: "2026-12-08T00:00:00.000Z",
              description: "NEFT CR INV-AA-501",
              reference: "SETU-INV-AA-501",
              direction: "CREDIT",
              amountPaise: 2360000,
              suggestedMatch: {
                entityType: "Invoice",
                entityId: "inv-aa-1",
                label: "INV-AA-501",
                outstandingPaise: 2360000,
                score: 90,
              },
            },
          ],
        },
      },
    });

    render(<AutomationAndReconciliation />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Fetch Bank Feed & Match/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Fetch Bank Feed & Match/i })
    );

    await waitFor(() => {
      expect(screen.getByText(/Invoice: INV-AA-501/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Verify IFSC/i }));
    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/api/open-banking/ifsc/SBIN0000691");
    });
  });
});
