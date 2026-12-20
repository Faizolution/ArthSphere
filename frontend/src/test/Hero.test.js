import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import Hero from "../landing_page/home/Hero";
import Awards from "../landing_page/home/Awards";
import Pricing from "../landing_page/home/Pricing";
import Navbar from "../landing_page/Navbar";

describe("Hero Component & Interactive Financial Sandbox", () => {
  test("renders live financial sandbox with required labels and chart", () => {
    render(<Hero />);

    expect(screen.getByText("Live Cash Flow Simulation")).toBeInTheDocument();
    expect(screen.getByText("AI-Powered Forecast")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: /13-week p10, p50, and p90 cash runway forecast chart/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByTestId("safety-floor-indicator")).toBeInTheDocument();
  });

  test("renders value proposition heading and description", () => {
    render(<Hero />);

    expect(screen.getByText("Predict Cash Deficits.")).toBeInTheDocument();
    expect(
      screen.getByText("Operate With Confidence.")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/AI-powered cash flow intelligence for small businesses/i)
    ).toBeInTheDocument();
  });

  test("renders call to action links pointing to dashboard", () => {
    render(<Hero />);

    const getStartedLink = screen.getByRole("link", {
      name: /get started/i,
    });
    expect(getStartedLink).toBeInTheDocument();
    expect(getStartedLink).toHaveAttribute(
      "href",
      expect.stringContaining("/signup")
    );

    const signInLink = screen.getByRole("link", {
      name: /sign in to terminal/i,
    });
    expect(signInLink).toBeInTheDocument();
    expect(signInLink).toHaveAttribute(
      "href",
      expect.stringContaining("/login")
    );
  });

  test("updates projected cash, P10/P50/P90 scenarios, and safety floor on slider change", () => {
    render(<Hero />);

    const initialCash = screen.getByTestId("projected-cash-value").textContent;
    const initialP10 = screen.getByTestId("scenario-p10").textContent;
    const initialP50 = screen.getByTestId("scenario-p50").textContent;
    const initialP90 = screen.getByTestId("scenario-p90").textContent;

    const delaySlider = screen.getByLabelText(
      /customer payment delay in days/i
    );
    fireEvent.change(delaySlider, { target: { value: "28" } });

    const expenseSlider = screen.getByLabelText(
      /added monthly operating expense in rupees/i
    );
    fireEvent.change(expenseSlider, { target: { value: "120000" } });

    expect(screen.getByTestId("projected-cash-value").textContent).not.toBe(
      initialCash
    );
    expect(screen.getByTestId("scenario-p10").textContent).not.toBe(initialP10);
    expect(screen.getByTestId("scenario-p50").textContent).not.toBe(initialP50);
    expect(screen.getByTestId("scenario-p90").textContent).not.toBe(initialP90);
    expect(screen.getByTestId("safety-floor-indicator").textContent).toMatch(
      /floor breach|deficit risk/i
    );
  });
});

describe("Awards Bento Grid", () => {
  test("renders all six Bento feature cards with key visual indicators", () => {
    render(<Awards />);

    expect(screen.getByText("AI Cash Flow Intelligence")).toBeInTheDocument();
    expect(
      screen.getByText("GST-Ready Financial Management")
    ).toBeInTheDocument();
    expect(screen.getByText("Precision Accounting")).toBeInTheDocument();
    expect(screen.getByText("64-bit Precision")).toBeInTheDocument();
    expect(screen.getByText("Secure Role-Based Access")).toBeInTheDocument();
    expect(screen.getAllByText("Admin").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Manager").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Staff").length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText("Integrated Business Operations")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Digital Payment Infrastructure")
    ).toBeInTheDocument();
  });
});

describe("Pricing Experience", () => {
  test("toggles between Monthly (₹499) and Annual (₹399) pricing", () => {
    render(
      <MemoryRouter>
        <Pricing />
      </MemoryRouter>
    );

    expect(screen.getByTestId("price-starter")).toHaveTextContent("₹0");
    expect(screen.getByTestId("price-growth")).toHaveTextContent("₹499");

    fireEvent.click(screen.getByRole("button", { name: /annual/i }));
    expect(screen.getByTestId("price-growth")).toHaveTextContent("₹399");
    expect(screen.getByText(/billed annually/i)).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: /get started/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /upgrade to pro/i })
    ).toBeInTheDocument();
  });
});

describe("Navbar Glassmorphism & Active Routing", () => {
  test("highlights active route via NavLink and toggles scroll class", () => {
    render(
      <MemoryRouter initialEntries={["/pricing"]}>
        <Navbar />
      </MemoryRouter>
    );

    const pricingLink = screen.getByRole("link", { name: "Pricing" });
    expect(pricingLink).toHaveClass("active");

    const aboutLink = screen.getByRole("link", { name: "About" });
    expect(aboutLink).not.toHaveClass("active");

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("as-navbar");
    expect(header).not.toHaveClass("is-scrolled");

    Object.defineProperty(window, "scrollY", { value: 64, writable: true });
    fireEvent.scroll(window);
    expect(header).toHaveClass("is-scrolled");

    const toggleBtn = screen.getByRole("button", {
      name: /toggle navigation menu/i,
    });
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
  });
});
