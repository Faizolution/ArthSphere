import React, { useState, useEffect } from "react";
import { Route, Routes } from "react-router-dom";

import Summary from "./Summary";
import CashFlowForecast from "./CashFlowForecast";
import Reports from "./Reports";
import Invoices from "./Invoices";
import SupplierBills from "./SupplierBills";
import Expenses from "./Expenses";
import Customers from "./Customers";
import Suppliers from "./Suppliers";
import AutomationAndReconciliation from "./AutomationAndReconciliation";
import BusinessSettings from "./BusinessSettings";
import AuditLogs from "./AuditLogs";
import WorkingCapitalSidebar from "./WorkingCapitalSidebar";
import CommandPalette from "./CommandPalette";
import { useLedger } from "../context/LedgerContext";

const EVENT_LABELS = {
  LEDGER_UPDATED: "Ledger updated and synced across workspace.",
  PAYMENT_RECEIVED: "New payment receipt recorded in ledger.",
  RECONCILIATION_COMMITTED: "Bank reconciliation batch committed.",
  REMINDERS_DISPATCHED: "Overdue invoice reminders dispatched.",
};

const Dashboard = ({ paletteOpen: controlledOpen, setPaletteOpen: setControlledOpen }) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [liveToast, setLiveToast] = useState(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const { lastLiveEvent } = useLedger();

  const isControlled = typeof controlledOpen === "boolean" && typeof setControlledOpen === "function";
  const paletteOpen = isControlled ? controlledOpen : internalOpen;
  const setPaletteOpen = isControlled ? setControlledOpen : setInternalOpen;

  // Surface live SSE events briefly as non-intrusive toast notifications
  useEffect(() => {
    if (!lastLiveEvent?.type) return undefined;
    const msg = EVENT_LABELS[lastLiveEvent.type] || `Live update: ${lastLiveEvent.type}`;
    setLiveToast({ id: Date.now(), message: msg });
    const timer = setTimeout(() => setLiveToast(null), 4500);
    return () => clearTimeout(timer);
  }, [lastLiveEvent]);

  // Single global Ctrl+K / Cmd+K listener + TopBar trigger listener
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    const onOpenEvent = () => {
      setPaletteOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("arthsphere:open-palette", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("arthsphere:open-palette", onOpenEvent);
    };
  }, [setPaletteOpen]);

  return (
    <div className="dashboard-container">
      <div className={`sidebar-rail-shell${sidebarCollapsed ? " collapsed" : ""}`}>
        <div className="sidebar-rail-inner" aria-hidden={sidebarCollapsed}>
          <WorkingCapitalSidebar />
        </div>
        <button
          type="button"
          className={`sidebar-rail-circle${sidebarCollapsed ? " collapsed" : ""}`}
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={sidebarCollapsed ? "Expand liquidity sidebar" : "Collapse liquidity sidebar"}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? "Show Liquidity Pulse" : "Hide Liquidity Pulse"}
        >
          <span className="sidebar-rail-dot" />
        </button>
      </div>

      <main className="content">
        <Routes>
          <Route exact path="/" element={<Summary />} />
          <Route path="/forecast" element={<CashFlowForecast />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/invoices" element={<Invoices />} />
          <Route path="/bills" element={<SupplierBills />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/suppliers" element={<Suppliers />} />
          <Route path="/automation" element={<AutomationAndReconciliation />} />
          <Route path="/settings" element={<BusinessSettings />} />
          <Route path="/audit-logs" element={<AuditLogs />} />
          <Route path="*" element={<Summary />} />
        </Routes>
      </main>

      {/* Live SSE Notification Toast */}
      {liveToast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            bottom: "18px",
            right: "18px",
            zIndex: 950,
            backgroundColor: "var(--as-surface)",
            color: "var(--as-text)",
            border: "1px solid var(--as-border-strong)",
            borderLeft: "4px solid #10B981",
            borderRadius: "8px",
            padding: "10px 14px",
            fontSize: "0.82rem",
            boxShadow: "var(--as-shadow-md)",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            maxWidth: "340px",
          }}
        >
          <span>{liveToast.message}</span>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            aria-label="Dismiss notification"
            style={{
              background: "transparent",
              border: "none",
              color: "var(--as-text-muted)",
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            ×
          </button>
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
};

export default Dashboard;
