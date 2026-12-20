import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";

import TopBar from "../components/TopBar";
import Summary from "../components/Summary";
import Dashboard from "../components/Dashboard";
import Invoices from "../components/Invoices";
import Login from "../components/auth/Login";
import Signup from "../components/auth/Signup";
import { ThemeProvider } from "../context/ThemeContext";
import apiClient from "../api/apiClient";

jest.mock("react-chartjs-2", () => ({
  Bar: () => <div data-testid="mock-bar-chart" />,
  Doughnut: () => <div data-testid="mock-doughnut-chart" />,
  Line: () => <div data-testid="mock-line-chart" />,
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

const mockUseAuth = jest.fn();
const mockUseLedger = jest.fn();

jest.mock("../context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock("../context/LedgerContext", () => ({
  useLedger: () => mockUseLedger(),
}));

describe("Pro Terminal Upgrade: TopBar, Theme, Skeletons, Command Palette, ConfirmModal & Auth", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");

    mockUseAuth.mockReturnValue({
      user: { id: "u1", name: "Vikram Desai", email: "vikram@desai.in" },
      business: {
        id: "b1",
        name: "Desai Wholesalers",
        currency: "INR",
        role: "OWNER",
      },
      businesses: [
        { id: "b1", name: "Desai Wholesalers", role: "OWNER" },
        { id: "b2", name: "Desai Logistics", role: "ADMIN" },
      ],
      businessVersion: 1,
      switchBusiness: jest.fn(),
      logout: jest.fn(),
      login: jest.fn().mockResolvedValue({}),
      register: jest.fn().mockResolvedValue({}),
    });

    mockUseLedger.mockReturnValue({
      ledgerSummary: {
        asOf: "2026-12-14T10:00:00.000Z",
        currency: "INR",
        cashPosition: {
          openingCashBalancePaise: 10000000,
          currentCashBalancePaise: 10600000,
          safetyThresholdPaise: 5000000,
          headroomPaise: 5600000,
          isBelowSafetyThreshold: false,
        },
        accountsReceivable: {
          outstandingPaise: 3900000,
          overduePaise: 1500000,
          activeInvoiceCount: 2,
          agingBuckets: {
            currentPaise: 2400000,
            overdue1To30Paise: 1500000,
            overdue31To60Paise: 0,
            overdue61PlusPaise: 0,
          },
        },
        accountsPayable: {
          billsOutstandingPaise: 2200000,
          unpaidExpensesPaise: 500000,
          totalPayablesPaise: 2700000,
          activeBillCount: 1,
          agingBuckets: {
            currentPaise: 2200000,
            overdue1To30Paise: 0,
            overdue31To60Paise: 0,
            overdue61PlusPaise: 0,
          },
        },
        projectedNetWorkingCashPaise: 11800000,
        gstSummary: {
          outputGstPaise: 900000,
          inputTaxCreditPaise: 200000,
          netGstPayablePaise: 700000,
        },
      },
      expenseCategories: [],
      loading: false,
      error: "",
      sseStatus: "connected",
      lastLiveEvent: null,
      refreshLedger: jest.fn(),
    });

    apiClient.get.mockResolvedValue({ data: { items: [] } });
  });

  test("TopBar displays real financial strip, SSE connection status, Command Palette trigger, and toggles Dark Terminal mode", () => {
    const openPaletteMock = jest.fn();
    render(
      <MemoryRouter>
        <ThemeProvider>
          <TopBar onOpenPalette={openPaletteMock} />
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByTestId("topbar-cash-value")).toHaveTextContent("₹1.06L");
    expect(screen.getByTestId("topbar-netwc-value")).toHaveTextContent("₹1.18L");
    expect(screen.getByTestId("sse-status-indicator")).toHaveTextContent("Live");

    fireEvent.click(
      screen.getByRole("button", { name: /open command palette/i })
    );
    expect(openPaletteMock).toHaveBeenCalledTimes(1);

    const themeBtn = screen.getByTestId("theme-toggle-btn");
    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("arthsphere_terminal_theme")).toBe("dark");
  });

  test("Summary renders skeleton loading states and real Needs Attention Today items", async () => {
    const defaultLedger = mockUseLedger();
    mockUseLedger.mockReturnValue({
      ledgerSummary: null,
      expenseCategories: [],
      loading: true,
      error: "",
      sseStatus: "reconnecting",
      refreshLedger: jest.fn(),
    });

    const { unmount } = render(
      <MemoryRouter>
        <ThemeProvider>
          <Summary />
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByLabelText("Loading metrics")).toBeInTheDocument();
    expect(screen.getByLabelText("Loading chart")).toBeInTheDocument();
    expect(screen.getByLabelText("Loading attention feed")).toBeInTheDocument();
    unmount();

    mockUseLedger.mockReturnValue(defaultLedger);
    apiClient.get.mockImplementation((url) => {
      if (url === "/api/invoices") {
        return Promise.resolve({
          data: {
            items: [
              {
                _id: "inv-over-1",
                invoiceNumber: "INV-OVERDUE-88",
                customer: { name: "Shree Traders" },
                outstandingAmountPaise: 420000,
                dueDate: "2026-12-01T00:00:00.000Z",
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { items: [], anomalies: [] } });
    });

    render(
      <MemoryRouter>
        <ThemeProvider>
          <Summary />
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/INV-OVERDUE-88 · Shree Traders/i)).toBeInTheDocument();
    });
    expect(screen.getByText("₹4,200.00")).toBeInTheDocument();
  });

  test("Command Palette opens via Ctrl+K, supports arrow-key navigation, and enforces RBAC", async () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <Dashboard />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    const searchInput = await screen.findByLabelText("Search commands");
    expect(searchInput).toBeInTheDocument();
    expect(screen.getByText("Create New Invoice")).toBeInTheDocument();
    expect(screen.getByText("User Management")).toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: "ArrowDown" });
    const options = screen.getAllByRole("option");
    expect(options[1]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(searchInput, { key: "Escape" });
    expect(screen.queryByLabelText("Search commands")).not.toBeInTheDocument();
  });

  test("DocumentLedgerView uses styled ConfirmModal before cancelling an invoice", async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === "/api/customers") {
        return Promise.resolve({ data: { items: [] } });
      }
      return Promise.resolve({
        data: {
          items: [
            {
              _id: "inv_cancel_1",
              invoiceNumber: "INV-2026-099",
              customer: { name: "Kiran Traders" },
              issueDate: "2026-12-01T00:00:00.000Z",
              dueDate: "2026-12-15T00:00:00.000Z",
              status: "ISSUED",
              isOverdue: false,
              currency: "INR",
              totalAmountPaise: 500000,
              amountReceivedPaise: 0,
              outstandingAmountPaise: 500000,
            },
          ],
          summary: {
            totalInvoicedPaise: 500000,
            totalReceivedPaise: 0,
            totalOutstandingPaise: 500000,
            overdueAmountPaise: 0,
            overdueCount: 0,
          },
          pagination: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
        },
      });
    });
    apiClient.post.mockResolvedValue({ data: {} });

    render(
      <MemoryRouter>
        <Invoices />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("INV-2026-099")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(screen.getByText("Cancel Invoice?")).toBeInTheDocument();
    expect(apiClient.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Confirm Cancel/i }));
    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        "/api/invoices/inv_cancel_1/cancel"
      );
    });
  });

  test("Split-screen Login & Signup display trust badges, password toggle, and inline validation", () => {
    const { unmount } = render(
      <MemoryRouter>
        <ThemeProvider>
          <Login />
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("Integer-Paise Ledger")).toBeInTheDocument();
    expect(screen.getByText("RBAC Multi-Tenant")).toBeInTheDocument();
    expect(screen.getByText("Audit Trail")).toBeInTheDocument();

    const pwInput = screen.getByLabelText("Password");
    expect(pwInput).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: /show password/i }));
    expect(pwInput).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(screen.getByText("Email address is required.")).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <ThemeProvider>
          <Signup />
        </ThemeProvider>
      </MemoryRouter>
    );

    const signupPw = screen.getByLabelText(/password \(minimum 8 characters\)/i);
    fireEvent.change(signupPw, { target: { value: "Str0ng!Pass" } });
    expect(screen.getByText("Strong password")).toBeInTheDocument();
  });
});
