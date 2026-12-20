import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { setPendingQuickAction } from "../utils/quickActionStore";

const CommandPalette = ({ open, onClose }) => {
  const { business, businesses, switchBusiness } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  const canWrite = Boolean(
    business?.role && ["OWNER", "ADMIN", "MEMBER"].includes(business.role)
  );
  const canAdmin = Boolean(
    business?.role && ["OWNER", "ADMIN"].includes(business.role)
  );

  const commands = useMemo(() => {
    const list = [
      // Navigation
      {
        id: "nav-dashboard",
        category: "Navigation",
        label: "Dashboard",
        hint: "/",
        keywords: "home summary overview kpi cash",
        run: () => navigate("/"),
      },
      {
        id: "nav-invoices",
        category: "Navigation",
        label: "Invoices",
        hint: "/invoices",
        keywords: "ar receivables billing upi qr pdf",
        run: () => navigate("/invoices"),
      },
      {
        id: "nav-bills",
        category: "Navigation",
        label: "Bills",
        hint: "/bills",
        keywords: "ap payables supplier vendor itc",
        run: () => navigate("/bills"),
      },
      {
        id: "nav-expenses",
        category: "Navigation",
        label: "Expenses",
        hint: "/expenses",
        keywords: "overheads rent payroll utilities ai",
        run: () => navigate("/expenses"),
      },
      {
        id: "nav-reports",
        category: "Navigation",
        label: "Reports",
        hint: "/reports",
        keywords: "pnl cashflow gst xlsx pdf export",
        run: () => navigate("/reports"),
      },
      {
        id: "nav-forecast",
        category: "Navigation",
        label: "Cash Flow Forecast",
        hint: "/forecast",
        keywords: "13-week ml runway p10 p50 p90 anomaly",
        run: () => navigate("/forecast"),
      },
      {
        id: "nav-customers",
        category: "Navigation",
        label: "Customers",
        hint: "/customers",
        keywords: "buyers gstin directory",
        run: () => navigate("/customers"),
      },
      {
        id: "nav-suppliers",
        category: "Navigation",
        label: "Suppliers",
        hint: "/suppliers",
        keywords: "vendors gstin directory",
        run: () => navigate("/suppliers"),
      },
      {
        id: "nav-automation",
        category: "Navigation",
        label: "Automation & Bank CSV",
        hint: "/automation",
        keywords: "reconciliation setu plaid csv recurring rules",
        run: () => navigate("/automation"),
      },
      ...(canAdmin
        ? [
            {
              id: "nav-audit",
              category: "Navigation",
              label: "Audit Trail",
              hint: "/audit-logs",
              keywords: "security immutable logs rbac",
              run: () => navigate("/audit-logs"),
            },
          ]
        : []),

      // Quick Actions (RBAC-aware)
      ...(canWrite
        ? [
            {
              id: "act-new-invoice",
              category: "Quick Actions",
              label: "Create New Invoice",
              hint: "Action",
              keywords: "add new invoice ar billing",
              run: () => {
                setPendingQuickAction("create-invoice");
                navigate("/invoices");
                window.dispatchEvent(
                  new CustomEvent("arthsphere:quick-action", {
                    detail: { action: "create-invoice" },
                  })
                );
              },
            },
            {
              id: "act-new-expense",
              category: "Quick Actions",
              label: "Create New Expense",
              hint: "Action",
              keywords: "add new expense overhead spend",
              run: () => {
                setPendingQuickAction("create-expense");
                navigate("/expenses");
                window.dispatchEvent(
                  new CustomEvent("arthsphere:quick-action", {
                    detail: { action: "create-expense" },
                  })
                );
              },
            },
            {
              id: "act-add-customer",
              category: "Quick Actions",
              label: "Add Customer",
              hint: "Action",
              keywords: "create customer gstin buyer",
              run: () => {
                setPendingQuickAction("create-customer");
                navigate("/customers");
                window.dispatchEvent(
                  new CustomEvent("arthsphere:quick-action", {
                    detail: { action: "create-customer" },
                  })
                );
              },
            },
            {
              id: "act-add-supplier",
              category: "Quick Actions",
              label: "Add Supplier",
              hint: "Action",
              keywords: "create supplier vendor gstin",
              run: () => {
                setPendingQuickAction("create-supplier");
                navigate("/suppliers");
                window.dispatchEvent(
                  new CustomEvent("arthsphere:quick-action", {
                    detail: { action: "create-supplier" },
                  })
                );
              },
            },
          ]
        : []),
      {
        id: "act-run-sim",
        category: "Quick Actions",
        label: "Run 13W Simulation",
        hint: "Forecast",
        keywords: "what-if counterfactual stress test runway",
        run: () => navigate("/forecast"),
      },

      // Organization & Workspace
      {
        id: "org-settings",
        category: "Organization",
        label: "Organization Settings",
        hint: "/settings",
        keywords: "cash floor gstin upi vpa currency",
        run: () => navigate("/settings"),
      },
      ...(canAdmin
        ? [
            {
              id: "org-users",
              category: "Organization",
              label: "User Management",
              hint: "/settings",
              keywords: "team members invite rbac roles",
              run: () => navigate("/settings"),
            },
          ]
        : []),
      {
        id: "org-theme",
        category: "Organization",
        label: isDark ? "Switch to Light Mode" : "Switch to Dark Terminal Mode",
        hint: "Theme",
        keywords: "dark light mode terminal appearance",
        run: () => toggleTheme(),
      },
    ];

    if (businesses && businesses.length > 1) {
      for (const b of businesses) {
        if (b.id === business?.id) continue;
        list.push({
          id: `org-switch-${b.id}`,
          category: "Organization",
          label: `Switch Organization: ${b.name}`,
          hint: b.role || "Switch",
          keywords: `switch organization business ${b.name}`,
          run: () => switchBusiness(b.id),
        });
      }
    }

    return list;
  }, [
    canWrite,
    canAdmin,
    navigate,
    isDark,
    toggleTheme,
    businesses,
    business?.id,
    switchBusiness,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q) ||
        cmd.hint.toLowerCase().includes(q)
    );
  }, [commands, query]);

  const grouped = useMemo(() => {
    const order = ["Navigation", "Quick Actions", "Organization"];
    const map = new Map();
    for (const cat of order) map.set(cat, []);
    filtered.forEach((item, flatIdx) => {
      if (!map.has(item.category)) map.set(item.category, []);
      map.get(item.category).push({ ...item, flatIdx });
    });
    return Array.from(map.entries()).filter(([, items]) => items.length > 0);
  }, [filtered]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex((prev) => {
      if (filtered.length === 0) return 0;
      return Math.min(prev, filtered.length - 1);
    });
  }, [filtered.length]);

  if (!open) return null;

  const executeItem = (item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex(
          (prev) => (prev - 1 + filtered.length) % filtered.length
        );
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      executeItem(filtered[selectedIndex] || filtered[0]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      className="as-palette-backdrop"
      onClick={onClose}
    >
      <div
        className="as-palette-modal"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "12px 14px",
            borderBottom: "1px solid var(--as-border)",
          }}
        >
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a command or search modules..."
            aria-label="Search commands"
            style={{
              width: "100%",
              border: "none",
              outline: "none",
              background: "transparent",
              fontSize: "0.92rem",
              color: "var(--as-text)",
            }}
          />
          <kbd className="as-kbd">Esc</kbd>
        </div>

        <div
          role="listbox"
          aria-label="Available commands"
          style={{ maxHeight: "340px", overflowY: "auto", padding: "8px" }}
        >
          {grouped.length === 0 ? (
            <div
              style={{
                padding: "20px 14px",
                textAlign: "center",
                fontSize: "0.84rem",
                color: "var(--as-text-muted)",
              }}
            >
              No matching commands found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map(([category, items]) => (
              <div key={category} style={{ marginBottom: "8px" }}>
                <div
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--as-text-muted)",
                    padding: "4px 10px",
                  }}
                >
                  {category}
                </div>
                {items.map((item) => {
                  const isSelected = item.flatIdx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`as-palette-item${isSelected ? " is-selected" : ""}`}
                      onMouseEnter={() => setSelectedIndex(item.flatIdx)}
                      onClick={() => executeItem(item)}
                    >
                      <span style={{ fontWeight: 600 }}>{item.label}</span>
                      <span className="as-kbd">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 14px",
            borderTop: "1px solid var(--as-border)",
            backgroundColor: "var(--as-surface-elevated)",
            fontSize: "0.71rem",
            color: "var(--as-text-muted)",
          }}
        >
          <span>Navigate with ↑ ↓</span>
          <span>Run with Enter · Esc to close</span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
