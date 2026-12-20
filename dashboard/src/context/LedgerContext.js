import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import apiClient from "../api/apiClient";
import { useAuth } from "./AuthContext";

const LedgerContext = createContext({
  ledgerSummary: null,
  expenseCategories: [],
  loading: false,
  error: "",
  lastLiveEvent: null,
  sseStatus: "disconnected", // "connected" | "reconnecting" | "disconnected"
  refreshLedger: async () => {},
});

/**
 * Shared provider fetching /api/ledger/summary and expense category breakdown once
 * per active business or mutation, avoiding redundant duplicate API calls across
 * TopBar, Summary, and WorkingCapitalSidebar.
 */
export const LedgerProvider = ({ children }) => {
  const { business, businessVersion, isAuthenticated } = useAuth();
  const [ledgerSummary, setLedgerSummary] = useState(null);
  const [expenseCategories, setExpenseCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastLiveEvent, setLastLiveEvent] = useState(null);
  const [sseStatus, setSseStatus] = useState("disconnected");

  const refreshLedger = useCallback(async () => {
    if (!isAuthenticated || !business?.id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const [summaryRes, expRes] = await Promise.all([
        apiClient.get("/api/ledger/summary"),
        apiClient.get("/api/operating-expenses", { params: { limit: 1 } }),
      ]);
      setLedgerSummary(summaryRes.data || null);
      setExpenseCategories(expRes.data?.summary?.byCategory || []);
    } catch (err) {
      const msg =
        err.response?.data?.error?.message ||
        err.message ||
        "Failed to load live ledger summary.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, business?.id]);

  useEffect(() => {
    refreshLedger();
  }, [refreshLedger, businessVersion]);

  // Real-time Server-Sent Events (SSE) subscription with genuine connection tracking
  useEffect(() => {
    if (
      process.env.NODE_ENV === "test" ||
      !isAuthenticated ||
      !business?.id ||
      typeof window === "undefined" ||
      typeof fetch !== "function"
    ) {
      setSseStatus("disconnected");
      return undefined;
    }

    const token = localStorage.getItem("arthsphere_token");
    if (!token) {
      setSseStatus("disconnected");
      return undefined;
    }

    let cancelled = false;
    let activeController = null;
    let retryTimer = null;
    let attempt = 0;
    const apiBase = process.env.REACT_APP_API_URL || "http://localhost:3002";

    const connectStream = async () => {
      if (cancelled) return;
      activeController = new AbortController();
      if (attempt > 0) {
        setSseStatus("reconnecting");
      }

      try {
        const resp = await fetch(`${apiBase}/api/events/stream`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "x-business-id": String(business.id),
          },
          signal: activeController.signal,
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`SSE HTTP ${resp.status}`);
        }

        attempt = 0;
        if (!cancelled) {
          setSseStatus("connected");
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!cancelled && !activeController.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";

          for (const frame of frames) {
            const dataLine = frame
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            try {
              const parsed = JSON.parse(dataLine.slice(5).trim());
              if (
                parsed?.type &&
                [
                  "LEDGER_UPDATED",
                  "PAYMENT_RECEIVED",
                  "RECONCILIATION_COMMITTED",
                  "REMINDERS_DISPATCHED",
                ].includes(parsed.type)
              ) {
                setLastLiveEvent(parsed);
                refreshLedger();
              }
            } catch (_) {
              // Ignore malformed heartbeat/comment frames
            }
          }
        }

        if (!cancelled && !activeController.signal.aborted) {
          throw new Error("SSE stream closed by server");
        }
      } catch (_) {
        if (cancelled) return;
        attempt += 1;
        if (attempt <= 4) {
          setSseStatus("reconnecting");
          const backoffMs = Math.min(10000, 1500 * Math.pow(2, attempt - 1));
          retryTimer = setTimeout(connectStream, backoffMs);
        } else {
          setSseStatus("disconnected");
        }
      }
    };

    connectStream();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (activeController) activeController.abort();
    };
  }, [isAuthenticated, business?.id, refreshLedger]);

  return (
    <LedgerContext.Provider
      value={{
        ledgerSummary,
        expenseCategories,
        loading,
        error,
        lastLiveEvent,
        sseStatus,
        refreshLedger,
      }}
    >
      {children}
    </LedgerContext.Provider>
  );
};

export const useLedger = () => useContext(LedgerContext);

export default LedgerContext;
