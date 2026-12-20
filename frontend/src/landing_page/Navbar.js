import React, { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";

const NAV_ITEMS = [
  { to: "/about", label: "About" },
  { to: "/product", label: "Platform" },
  { to: "/pricing", label: "Pricing" },
  { to: "/security", label: "Security" },
  { to: "/support", label: "Support" },
];

function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 16);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const closeMobile = () => setMobileOpen(false);

  return (
    <header className={`as-navbar${scrolled ? " is-scrolled" : ""}`}>
      <nav
        className="navbar navbar-expand-lg navbar-light py-0"
        aria-label="Primary Navigation"
        style={{ background: "transparent", boxShadow: "none" }}
      >
        <div className="container">
          <Link className="as-brand" to="/" onClick={closeMobile}>
            <span className="as-brand-mark" aria-hidden="true">
              <i className="fa fa-line-chart" />
            </span>
            <span>ArthSphere</span>
          </Link>

          <button
            className="navbar-toggler border-0"
            type="button"
            aria-controls="navbarNav"
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            <span className="navbar-toggler-icon" />
          </button>

          <div
            className={`collapse navbar-collapse${mobileOpen ? " show" : ""}`}
            id="navbarNav"
          >
            <ul className="navbar-nav mx-auto align-items-lg-center py-2 py-lg-0">
              {NAV_ITEMS.map((item) => (
                <li key={item.to} className="nav-item">
                  <NavLink
                    to={item.to}
                    onClick={closeMobile}
                    className={({ isActive }) =>
                      `nav-link as-nav-link${isActive ? " active" : ""}`
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>

            <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center gap-2 pb-3 pb-lg-0">
              <a
                className="as-nav-signin text-center"
                href={`${dashboardUrl}/login`}
                onClick={closeMobile}
              >
                Sign In
              </a>
              <a
                className="as-nav-cta justify-content-center"
                href={`${dashboardUrl}/signup`}
                onClick={closeMobile}
              >
                <span>Get Started</span>
                <i className="fa fa-arrow-right" style={{ fontSize: "0.75rem" }} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
}

export default Navbar;
