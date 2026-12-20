import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const Menu = () => {
  const [openMenu, setOpenMenu] = useState(null);
  const { user, business, businesses, switchBusiness, logout } = useAuth();
  const location = useLocation();
  const navRef = useRef(null);

  const canViewAudit = Boolean(
    business?.role && ["OWNER", "ADMIN"].includes(business.role)
  );

  const navGroups = [
    {
      id: "ledger",
      label: "Ledger",
      items: [
        { path: "/invoices", label: "Invoices", desc: "Receivables & UPI QR" },
        { path: "/bills", label: "Bills", desc: "Supplier payables & ITC" },
        { path: "/expenses", label: "Expenses", desc: "Overheads & AI tags" },
      ],
    },
    {
      id: "parties",
      label: "Parties",
      items: [
        { path: "/customers", label: "Customers", desc: "Buyers & GSTINs" },
        { path: "/suppliers", label: "Suppliers", desc: "Vendor directory" },
      ],
    },
    {
      id: "intelligence",
      label: "Intelligence",
      items: [
        { path: "/forecast", label: "Forecast", desc: "13-week ML cash runway" },
        { path: "/reports", label: "Reports", desc: "P&L, Cash Flow & XLSX" },
        { path: "/automation", label: "Automation & CSV", desc: "Bank CSV sync & rules" },
      ],
    },
    {
      id: "workspace",
      label: "Workspace",
      items: [
        { path: "/settings", label: "Settings", desc: "Cash floor, GSTIN & UPI" },
        ...(canViewAudit
          ? [{ path: "/audit-logs", label: "Audit Log", desc: "Immutable RBAC trail" }]
          : []),
      ],
    },
  ];

  useEffect(() => {
    if (!openMenu) return;

    const handleOutsideClick = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenMenu(null);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [openMenu]);

  const isActive = (path) => {
    if (path === "/" && location.pathname === "/") return true;
    if (path !== "/" && location.pathname.startsWith(path)) return true;
    return false;
  };

  const getMenuClass = (path) => (isActive(path) ? "menu selected" : "menu");

  const initials = user?.name
    ? user.name
        .split(" ")
        .filter(Boolean)
        .map((n) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "AS";

  const toggleMenu = (id) => {
    setOpenMenu((prev) => (prev === id ? null : id));
  };

  return (
    <div ref={navRef} className="menu-container">
      <nav className="menus" aria-label="Main Navigation">
        <ul>
          <li>
            <Link
              style={{ textDecoration: "none" }}
              to="/"
              onClick={() => setOpenMenu(null)}
            >
              <p className={getMenuClass("/")}>Dashboard</p>
            </Link>
          </li>

          {navGroups.map((group) => {
            const groupActive = group.items.some((item) => isActive(item.path));
            const isOpen = openMenu === group.id;
            return (
              <li key={group.id} className="nav-dropdown-wrapper">
                <button
                  type="button"
                  className={`nav-dropdown-trigger${groupActive ? " active" : ""}`}
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  onClick={() => toggleMenu(group.id)}
                >
                  <span>{group.label}</span>
                  <span className="nav-caret" aria-hidden="true">
                    {isOpen ? "▴" : "▾"}
                  </span>
                </button>

                <div
                  role="menu"
                  className={`nav-dropdown-panel${isOpen ? " open" : ""}`}
                >
                  {group.items.map((item) => (
                    <Link
                      key={item.path}
                      to={item.path}
                      role="menuitem"
                      className={`nav-dropdown-link${isActive(item.path) ? " active" : ""}`}
                      onClick={() => setOpenMenu(null)}
                    >
                      <p className={getMenuClass(item.path)}>{item.label}</p>
                      <span className="nav-dropdown-desc">{item.desc}</span>
                    </Link>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>

        <hr className="menu-divider" />

        <div
          className="profile"
          onClick={() => toggleMenu("profile")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleMenu("profile");
            }
          }}
          role="button"
          tabIndex={0}
          aria-haspopup="menu"
          aria-expanded={openMenu === "profile"}
          aria-label="User account menu"
        >
          <div className="avatar" title={user?.name || "User Profile"}>
            {initials}
          </div>
          <p className="username">
            {user?.name ? user.name.split(" ")[0] : "Account"}{" "}
            <span
              style={{
                fontSize: "0.65rem",
                marginLeft: "2px",
                color: "var(--as-text-muted)",
              }}
            >
              ▾
            </span>
          </p>

          {openMenu === "profile" && (
            <div
              role="menu"
              className="as-profile-menu"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  marginBottom: "10px",
                  borderBottom: "1px solid var(--as-border)",
                  paddingBottom: "8px",
                }}
              >
                <p
                  style={{
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    color: "var(--as-text)",
                    margin: 0,
                  }}
                >
                  {user?.name || "User"}
                </p>
                <p
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--as-text-muted)",
                    margin: "2px 0 0 0",
                    wordBreak: "break-all",
                  }}
                >
                  {user?.email || ""}
                </p>
              </div>

              {business && (
                <div style={{ marginBottom: "12px" }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontSize: "0.7rem",
                      fontWeight: 600,
                      backgroundColor: "var(--as-accent-soft)",
                      color: "var(--as-accent-text)",
                      padding: "2px 6px",
                      borderRadius: "4px",
                      marginBottom: "6px",
                    }}
                  >
                    {business.role || "OWNER"}
                  </span>

                  {businesses && businesses.length > 1 ? (
                    <div>
                      <label
                        style={{
                          display: "block",
                          fontSize: "0.7rem",
                          color: "var(--as-text-muted)",
                          marginBottom: "4px",
                        }}
                      >
                        Switch Organization
                      </label>
                      <select
                        aria-label="Switch business organization"
                        value={business.id}
                        onChange={(e) => {
                          switchBusiness(e.target.value);
                          setOpenMenu(null);
                        }}
                        style={{
                          width: "100%",
                          padding: "5px 6px",
                          fontSize: "0.78rem",
                          border: "1px solid var(--as-border-strong)",
                          backgroundColor: "var(--as-surface-elevated)",
                          color: "var(--as-text)",
                          borderRadius: "5px",
                        }}
                      >
                        {businesses.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.role})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <p
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--as-text-subtle)",
                        fontWeight: 500,
                        margin: 0,
                      }}
                    >
                      {business.name}
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  logout();
                }}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  color: "var(--as-danger)",
                  backgroundColor: "var(--as-danger-bg)",
                  border: "1px solid var(--as-danger-border)",
                  borderRadius: "6px",
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </nav>
    </div>
  );
};

export default Menu;
