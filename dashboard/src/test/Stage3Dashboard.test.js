import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import Summary from "../components/Summary";
import Invoices from "../components/Invoices";
import Expenses from "../components/Expenses";
import BusinessSettings from "../components/BusinessSettings";
import Menu from "../components/Menu";
import apiClient from "../api/apiClient";

jest.mock("react-chartjs-2", () => ({
  Bar: () => <div data-testid="mock-bar-chart" />,
  Doughnut: () => <div data-testid="mock-doughnut-chart" />,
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

describe("Stage 3: Unified ArthSphere Dashboard Components", () => {
  let refreshLedgerMock;

  beforeEach(() => {
    jest.clearAllMocks();
    refreshLedgerMock = jest.fn().mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue({
      user: { id: "u1", name: "Vikram Desai", email: "vikram@desai.in" },
      business: {
        id: "b1",
        name: "Desai Wholesalers",
        currency: "INR",
        safetyThreshold: 5000000,
        role: "OWNER",
      },
      businesses: [
        { id: "b1", name: "Desai Wholesalers", role: "OWNER" },
        { id: "b2", name: "Desai Logistics", role: "ADMIN" },
      ],
      businessVersion: 1,
      switchBusiness: jest.fn(),
      refreshAuthContext: jest.fn().mockResolvedValue(undefined),
      logout: jest.fn(),
    });

    mockUseLedger.mockReturnValue({
      ledgerSummary: {
        currency: "INR",
        cashPosition: {
          openingCashBalancePaise: 10000000,
          cashInflowsPaise: 2000000,
          supplierOutflowsPaise: 1000000,
          paidExpensesPaise: 400000,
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
          agingBuckets: {
            currentPaise: 2200000,
            overdue1To30Paise: 0,
            overdue31To60Paise: 0,
            overdue61PlusPaise: 0,
          },
        },
        gstSummary: {
          outputGstPaise: 900000,
          inputTaxCreditPaise: 200000,
          netGstPayablePaise: 700000,
        },
      },
      expenseCategories: [{ category: "RENT", totalPaise: 500000, count: 1 }],
      loading: false,
      error: "",
      refreshLedger: refreshLedgerMock,
    });
  });

  test("Summary renders live cash balance, receivables, payables, GST KPIs and aging chart", () => {
    render(
      <MemoryRouter>
        <Summary />
      </MemoryRouter>
    );

    expect(screen.getByText(/Hi, Vikram — Desai Wholesalers/i)).toBeInTheDocument();
    expect(screen.getByText(/Current Cash Balance/i)).toBeInTheDocument();
    expect(screen.getByText(/₹1,06,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/₹39,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/₹27,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/₹7,000\.00/)).toBeInTheDocument();
    expect(screen.getByTestId("mock-bar-chart")).toBeInTheDocument();
  });

  test("Invoices converts rupee inputs into exact integer paise on create", async () => {
    apiClient.get.mockImplementation((url) => {
      if (url === "/api/customers") {
        return Promise.resolve({
          data: { items: [{ _id: "cust_1", name: "Bharat Mart", isActive: true }] },
        });
      }
      return Promise.resolve({
        data: {
          items: [],
          summary: {
            totalInvoicedPaise: 0,
            totalReceivedPaise: 0,
            totalOutstandingPaise: 0,
            overdueAmountPaise: 0,
            overdueCount: 0,
          },
          pagination: { page: 1, limit: 10, totalItems: 0, totalPages: 1 },
        },
      });
    });
    apiClient.post.mockResolvedValueOnce({ data: { invoice: { _id: "inv_1" } } });

    render(
      <MemoryRouter>
        <Invoices />
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /\+ new invoice/i })).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: /\+ new invoice/i }));

    await waitFor(() =>
      expect(screen.getByText("Bharat Mart")).toBeInTheDocument()
    );

    fireEvent.change(screen.getByPlaceholderText("INV-2026-001"), {
      target: { value: "INV-STAGE3-01" },
    });
    fireEvent.change(screen.getByPlaceholderText("Description"), {
      target: { value: "Cotton Bales" },
    });
    fireEvent.change(screen.getByPlaceholderText("Unit Price (₹)"), {
      target: { value: "100.50" },
    });

    fireEvent.click(screen.getByRole("button", { name: /save document/i }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        "/api/invoices",
        expect.objectContaining({
          customerId: "cust_1",
          invoiceNumber: "INV-STAGE3-01",
          lineItems: [
            expect.objectContaining({
              description: "Cotton Bales",
              quantity: 1,
              unitPrice: 10050,
            }),
          ],
        })
      );
      expect(refreshLedgerMock).toHaveBeenCalled();
    });
  });

  test("Expenses creates an UNPAID operating expense in exact paise and marks paid", async () => {
    apiClient.get.mockResolvedValue({
      data: {
        items: [
          {
            _id: "exp_1",
            description: "Office Rent",
            category: "RENT",
            amount: 1500000,
            currency: "INR",
            expenseDate: "2026-12-01T00:00:00.000Z",
            status: "UNPAID",
            isOverdue: false,
          },
        ],
        summary: {
          totalPaidPaise: 0,
          totalUnpaidPaise: 1500000,
          overdueUnpaidPaise: 0,
          overdueCount: 0,
          paidCount: 0,
          unpaidCount: 1,
        },
        pagination: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
      },
    });
    apiClient.post.mockResolvedValue({ data: { expense: { _id: "exp_1", status: "PAID" } } });

    render(<Expenses />);

    await waitFor(() => expect(screen.getByText("Office Rent")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /mark paid/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm paid/i }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        "/api/operating-expenses/exp_1/pay",
        expect.objectContaining({ paymentMethod: "BANK_TRANSFER" })
      );
      expect(refreshLedgerMock).toHaveBeenCalled();
    });
  });

  test("BusinessSettings saves openingCashBalance in paise and Menu switches businesses", async () => {
    const switchBusinessMock = jest.fn();
    mockUseAuth.mockReturnValue({
      ...mockUseAuth(),
      switchBusiness: switchBusinessMock,
    });

    apiClient.get.mockImplementation((url) => {
      if (url === "/api/businesses/current") {
        return Promise.resolve({
          data: {
            business: {
              id: "b1",
              name: "Desai Wholesalers",
              currency: "INR",
              openingCashBalance: 10000000,
              safetyThreshold: 5000000,
              gstin: "27AAPFU0939F1ZV",
              requiresLegacyConversion: false,
            },
          },
        });
      }
      return Promise.resolve({
        data: {
          items: [
            { id: "m1", name: "Vikram Desai", email: "vikram@desai.in", role: "OWNER" },
          ],
        },
      });
    });
    apiClient.patch.mockResolvedValue({ data: { business: {} } });

    render(
      <MemoryRouter>
        <Menu />
        <BusinessSettings />
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByDisplayValue("Desai Wholesalers")).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: /save settings/i }));
    await waitFor(() => {
      expect(apiClient.patch).toHaveBeenCalledWith(
        "/api/businesses/current",
        expect.objectContaining({
          openingCashBalance: 10000000,
          safetyThreshold: 5000000,
        })
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /user account menu/i }));
    const switcher = screen.getByLabelText(/switch business organization/i);
    fireEvent.change(switcher, { target: { value: "b2" } });
    expect(switchBusinessMock).toHaveBeenCalledWith("b2");
  });
});
