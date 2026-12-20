/**
 * Single source of truth for ArthSphere workspace tiers.
 * Preserves the exact pricing rules and feature definitions used across the app.
 */
export const PRICING_PLANS = [
  {
    id: "starter",
    name: "Starter",
    tierLabel: "Free",
    monthlyPrice: 0,
    annualPrice: 0,
    tagline: "For solo wholesalers & freelancers starting structured ledgers.",
    ctaHome: "Get Started",
    ctaPricing: "Start Free Workspace",
    ctaType: "outline",
    features: [
      "1 Business Workspace (INR / multi-currency)",
      "Unlimited Customer & Supplier GSTIN directory",
      "GST PDF Invoices with embedded NPCI UPI QR",
      "Accounts Receivable & Payable aging summary",
      "Bank CSV statement reconciliation",
    ],
    unavailableFeatures: [
      "Multi-business switching & 10-member 4-tier RBAC",
      "13-Week ML Cash Runway & What-If Simulator",
      "AI expense categorization & anomaly detection",
      "Full immutable audit log & XLSX/PDF exports",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    tierLabel: "Pro / Team",
    monthlyPrice: 499,
    annualPrice: 399,
    popular: true,
    tagline: "For growing SMBs automating cash forecasting & team access.",
    ctaHome: "Upgrade to Pro",
    ctaPricing: "Start 14-Day Trial",
    ctaType: "solid",
    features: [
      "Multi-business switching from one login",
      "Up to 10 team members with 4-tier RBAC",
      "13-Week ML Cash Runway & What-If Simulator",
      "AI expense categorization & anomaly detection",
      "Automated recurring rules & overdue reminders",
      "Full immutable audit log & XLSX/PDF exports",
    ],
    unavailableFeatures: [],
  },
  {
    id: "scale",
    name: "Scale",
    tierLabel: "Enterprise",
    monthlyPrice: null,
    annualPrice: null,
    tagline: "For multi-branch distributors needing dedicated cloud hosting.",
    ctaHome: "Contact Deployment Team",
    ctaPricing: "Contact Deployment Team",
    ctaType: "link",
    features: [
      "Unlimited workspaces & team seats",
      "Dedicated Docker / private VPC deployment",
      "Custom Setu AA / Plaid / Razorpay webhook pipelines",
      "Custom ERP & GST reconciliation adapters",
      "Dedicated onboarding & SLA support",
    ],
    unavailableFeatures: [],
  },
];

export function computeAnnualSavingsPercent(monthlyPrice, annualPrice) {
  if (!monthlyPrice || annualPrice == null || annualPrice >= monthlyPrice) {
    return 0;
  }
  return Math.round(((monthlyPrice - annualPrice) / monthlyPrice) * 100);
}
