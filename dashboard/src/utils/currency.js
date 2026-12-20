/**
 * Shared integer minor-unit (paise) formatting and conversion helpers.
 * Keeps all UI inputs/displays cleanly separated from exact integer paise payloads.
 */

const CURRENCY_LOCALES = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
};

export function formatMoney(paise, currency = "INR") {
  const safePaise = Number.isFinite(Number(paise)) ? Number(paise) : 0;
  const major = safePaise / 100;
  const code = CURRENCY_LOCALES[currency] ? currency : "INR";
  const locale = CURRENCY_LOCALES[code];

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch (_) {
    return `${code} ${major.toFixed(2)}`;
  }
}

export function formatCompactMoney(paise, currency = "INR") {
  const safePaise = Number.isFinite(Number(paise)) ? Number(paise) : 0;
  const major = safePaise / 100;
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "₹";
  const abs = Math.abs(major);
  const sign = major < 0 ? "-" : "";

  if (currency === "INR") {
    if (abs >= 1e7) return `${sign}${symbol}${(abs / 1e7).toFixed(2)}Cr`;
    if (abs >= 1e5) return `${sign}${symbol}${(abs / 1e5).toFixed(2)}L`;
    if (abs >= 1e3) return `${sign}${symbol}${(abs / 1e3).toFixed(1)}k`;
  } else {
    if (abs >= 1e6) return `${sign}${symbol}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${symbol}${(abs / 1e3).toFixed(1)}k`;
  }
  return `${sign}${symbol}${abs.toFixed(2)}`;
}

/**
 * Converts a major-unit string/number (e.g. "1250.50") to exact integer minor units (125050).
 * Returns null if invalid or negative (unless allowNegative is true).
 */
export function majorToMinorUnits(rawValue, { allowNegative = false } = {}) {
  if (rawValue === "" || rawValue === null || rawValue === undefined) {
    return null;
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return null;
  if (!allowNegative && num < 0) return null;
  const minor = Math.round(num * 100);
  if (!Number.isSafeInteger(minor)) return null;
  return minor;
}

export function minorToMajorInput(paise) {
  if (paise === undefined || paise === null || !Number.isFinite(Number(paise))) {
    return "0.00";
  }
  return (Number(paise) / 100).toFixed(2);
}

export function formatDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function toDateInputValue(value) {
  if (!value) {
    return new Date().toISOString().slice(0, 10);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return d.toISOString().slice(0, 10);
}

export function generateIdempotencyKey(prefix = "web") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const STATUS_STYLES = {
  DRAFT: { bg: "#F1F5F9", color: "#475569", border: "#CBD5E1" },
  ISSUED: { bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE" },
  RECEIVED: { bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE" },
  PARTIALLY_PAID: { bg: "#FEF3C7", color: "#B45309", border: "#FDE68A" },
  PAID: { bg: "#ECFDF5", color: "#047857", border: "#A7F3D0" },
  UNPAID: { bg: "#FEF3C7", color: "#B45309", border: "#FDE68A" },
  OVERDUE: { bg: "#FEF2F2", color: "#B91C1C", border: "#FECACA" },
  CANCELLED: { bg: "#F8FAFC", color: "#94A3B8", border: "#E2E8F0" },
};
