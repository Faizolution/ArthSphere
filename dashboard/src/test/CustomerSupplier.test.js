import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import Customers from "../components/Customers";
import Suppliers from "../components/Suppliers";
import Menu from "../components/Menu";
import apiClient from "../api/apiClient";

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

jest.mock("../context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

describe("Dashboard Customer & Supplier Management UI Suite", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: "u1", name: "Rajesh Sharma", email: "rajesh@sme.in" },
      business: { id: "b1", name: "Alpha Wholesale", role: "OWNER" },
      isAuthenticated: true,
      isLoading: false,
      logout: jest.fn(),
    });
  });

  test("renders loading state and then empty state when no customers exist", async () => {
    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [],
        items: [],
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

    render(<Customers />);

    expect(screen.getByText(/loading customers/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/no customers found/i)).toBeInTheDocument();
    });
  });

  test("renders customer list, search, and pagination controls", async () => {
    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [
          {
            _id: "cust_1",
            name: "Mahavir Traders",
            contactPerson: "Suresh Jain",
            phone: "9876543210",
            email: "suresh@mahavir.in",
            gstin: "27AAPFU0939F1ZV",
            city: "Pune",
            state: "Maharashtra",
            isActive: true,
          },
        ],
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 15,
          totalPages: 2,
          hasNextPage: true,
          hasPrevPage: false,
        },
      },
    });

    render(<Customers />);

    await waitFor(() => {
      expect(screen.getByText("Mahavir Traders")).toBeInTheDocument();
    });

    expect(screen.getByText("Suresh Jain")).toBeInTheDocument();
    expect(screen.getByText("27AAPFU0939F1ZV")).toBeInTheDocument();
    expect(screen.getByText("Pune, Maharashtra")).toBeInTheDocument();
    expect(screen.getByText(/showing page 1 of 2/i)).toBeInTheDocument();

    // Test search submission
    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [],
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

    const searchInput = screen.getByPlaceholderText(/search customers/i);
    fireEvent.change(searchInput, { target: { value: "Pune" } });
    fireEvent.click(screen.getByRole("button", { name: /^search$/i }));

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenLastCalledWith("/api/customers", {
        params: { page: 1, limit: 10, search: "Pune" },
      });
    });
  });

  test("validates create form inputs inline before calling API and submits valid payload", async () => {
    apiClient.get.mockResolvedValue({
      data: {
        customers: [],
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

    render(<Customers />);

    await waitFor(() => {
      expect(screen.getByText(/no customers found/i)).toBeInTheDocument();
    });

    // Open Add Customer modal
    fireEvent.click(screen.getAllByRole("button", { name: /\+ add customer/i })[0]);

    // Submit empty form -> should show inline validation error without calling apiClient.post
    fireEvent.click(screen.getByRole("button", { name: /create customer/i }));
    expect(await screen.findByText(/customer name is required/i)).toBeInTheDocument();
    expect(apiClient.post).not.toHaveBeenCalled();

    // Enter invalid GSTIN and invalid email
    fireEvent.change(screen.getByLabelText(/customer name/i), {
      target: { value: "Apex Enterprises" },
    });
    fireEvent.change(screen.getByLabelText(/gstin/i), {
      target: { value: "BADGST" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "bad-email" },
    });

    fireEvent.click(screen.getByRole("button", { name: /create customer/i }));
    expect(
      await screen.findByText(/enter a valid 15-character indian gstin/i)
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/please enter a valid email address/i)
    ).toBeInTheDocument();
    expect(apiClient.post).not.toHaveBeenCalled();

    // Fix inputs and submit
    fireEvent.change(screen.getByLabelText(/gstin/i), {
      target: { value: "27AAPFU0939F1ZV" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "billing@apex.in" },
    });

    apiClient.post.mockResolvedValueOnce({
      data: {
        message: "Customer created successfully.",
        customer: { _id: "c_new", name: "Apex Enterprises" },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /create customer/i }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        "/api/customers",
        expect.objectContaining({
          name: "Apex Enterprises",
          gstin: "27AAPFU0939F1ZV",
          email: "billing@apex.in",
          isActive: true,
        })
      );
    });

    expect(
      await screen.findByText(/customer "Apex Enterprises" created successfully/i)
    ).toBeInTheDocument();
  });

  test("handles edit submission and displays API error state when request fails", async () => {
    apiClient.get.mockResolvedValueOnce({
      data: {
        suppliers: [
          {
            _id: "sup_1",
            name: "Surat Textile Mills",
            contactPerson: "Kiran Shah",
            phone: "9123456789",
            isActive: true,
          },
        ],
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      },
    });

    render(<Suppliers />);

    await waitFor(() => {
      expect(screen.getByText("Surat Textile Mills")).toBeInTheDocument();
    });

    // Click Edit button
    fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));

    const nameInput = screen.getByLabelText(/supplier name/i);
    expect(nameInput).toHaveValue("Surat Textile Mills");

    fireEvent.change(nameInput, {
      target: { value: "Surat Textile Mills Pvt Ltd" },
    });

    // Simulate failed PATCH call first
    apiClient.patch.mockRejectedValueOnce({
      response: {
        data: {
          error: {
            message: "A supplier with the same GSTIN already exists in your business.",
            code: "DUPLICATE_RECORD",
          },
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(
      await screen.findByText(
        /a supplier with the same gstin already exists in your business/i
      )
    ).toBeInTheDocument();
  });

  test("renders Menu navigation with ArthSphere financial module links and RBAC Audit Log", () => {
    render(
      <MemoryRouter initialEntries={["/customers"]}>
        <Menu />
      </MemoryRouter>
    );

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Invoices")).toBeInTheDocument();
    expect(screen.getByText("Bills")).toBeInTheDocument();
    expect(screen.getByText("Expenses")).toBeInTheDocument();
    expect(screen.getByText("Customers")).toBeInTheDocument();
    expect(screen.getByText("Suppliers")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.getByText("Audit Log")).toBeInTheDocument();

    // Verify active class on Customers
    expect(screen.getByText("Customers")).toHaveClass("menu selected");
  });

  test("handles delete confirmation, 409 linked financial history error, and Deactivate Instead fallback", async () => {
    apiClient.get.mockResolvedValue({
      data: {
        customers: [
          {
            _id: "cust_linked",
            name: "Linked Customer Co",
            contactPerson: "Anil Kumar",
            phone: "9876500001",
            isActive: true,
          },
        ],
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      },
    });

    render(<Customers />);

    await waitFor(() => {
      expect(screen.getByText("Linked Customer Co")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
    expect(screen.getByText(/delete customer "linked customer co"\?/i)).toBeInTheDocument();

    apiClient.delete.mockRejectedValueOnce({
      response: {
        data: {
          error: {
            message:
              "Cannot delete customer with 1 linked invoice(s). Deactivate the customer instead to preserve financial history.",
            code: "CUSTOMER_HAS_INVOICES",
          },
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    expect(
      await screen.findByText(/cannot delete customer with 1 linked invoice/i)
    ).toBeInTheDocument();

    // Click Deactivate Instead
    apiClient.patch.mockResolvedValueOnce({
      data: {
        message: "Customer updated successfully.",
        customer: { _id: "cust_linked", name: "Linked Customer Co", isActive: false },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /deactivate instead/i }));

    await waitFor(() => {
      expect(apiClient.patch).toHaveBeenCalledWith("/api/customers/cust_linked", {
        isActive: false,
      });
    });

    expect(
      await screen.findByText(/customer "Linked Customer Co" has been deactivated/i)
    ).toBeInTheDocument();
  });

  test("automatically falls back to previous page when deleting the last item on page > 1", async () => {
    // Initial load on page 1
    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [{ _id: "c1", name: "Page 1 Customer", isActive: true }],
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 11,
          totalPages: 2,
          hasNextPage: true,
          hasPrevPage: false,
        },
      },
    });

    render(<Customers />);

    await waitFor(() => {
      expect(screen.getByText("Page 1 Customer")).toBeInTheDocument();
    });

    // Navigate to Page 2
    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [{ _id: "c11", name: "Last Customer Page 2", isActive: true }],
        pagination: {
          page: 2,
          limit: 10,
          totalItems: 11,
          totalPages: 2,
          hasNextPage: false,
          hasPrevPage: true,
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    await waitFor(() => {
      expect(screen.getByText("Last Customer Page 2")).toBeInTheDocument();
    });

    // Delete the only item on Page 2
    apiClient.delete.mockResolvedValueOnce({
      data: { message: "Customer deleted successfully." },
    });

    // First refetch after delete requests page 2 -> returns empty items with totalItems: 10, totalPages: 1
    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [],
        pagination: {
          page: 2,
          limit: 10,
          totalItems: 10,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: true,
        },
      },
    });

    // Automatic fallback refetches page 1
    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [{ _id: "c1", name: "Page 1 Customer", isActive: true }],
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 10,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => {
      expect(screen.getByText("Page 1 Customer")).toBeInTheDocument();
    });

    expect(apiClient.get).toHaveBeenLastCalledWith("/api/customers", {
      params: { page: 1, limit: 10 },
    });
  });

  test("hides write and delete controls when user has VIEWER role", async () => {
    mockUseAuth.mockReturnValue({
      user: { id: "u_viewer", name: "Viewer User", email: "viewer@sme.in" },
      business: { id: "b1", name: "Alpha Wholesale", role: "VIEWER" },
      isAuthenticated: true,
      isLoading: false,
      logout: jest.fn(),
    });

    apiClient.get.mockResolvedValueOnce({
      data: {
        customers: [
          {
            _id: "cust_1",
            name: "Read Only Customer",
            isActive: true,
          },
        ],
        pagination: {
          page: 1,
          limit: 10,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      },
    });

    render(<Customers />);

    await waitFor(() => {
      expect(screen.getByText("Read Only Customer")).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: /\+ add customer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^delete$/i })).not.toBeInTheDocument();
  });

  test("opens profile dropdown on click and invokes logout when clicking Sign Out", () => {
    const logoutMock = jest.fn();
    mockUseAuth.mockReturnValue({
      user: { id: "u1", name: "Faiz Ahmad", email: "faiz@sme.in" },
      business: { id: "b1", name: "Alpha Wholesale", role: "OWNER" },
      isAuthenticated: true,
      isLoading: false,
      logout: logoutMock,
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Menu />
      </MemoryRouter>
    );

    const profileTrigger = screen.getByRole("button", {
      name: /user account menu/i,
    });
    expect(screen.queryByRole("button", { name: /sign out/i })).not.toBeInTheDocument();

    fireEvent.click(profileTrigger);
    expect(screen.getByText("Faiz Ahmad")).toBeInTheDocument();
    expect(screen.getByText("faiz@sme.in")).toBeInTheDocument();

    const signOutBtn = screen.getByRole("button", { name: /sign out/i });
    fireEvent.click(signOutBtn);
    expect(logoutMock).toHaveBeenCalledTimes(1);
  });
});
