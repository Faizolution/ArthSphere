import React from "react";
import { Link } from "react-router-dom";

function Footer() {
  return (
    <footer className="as-footer mt-4">
      <div className="container py-4 py-md-5">
        <div className="row g-4">
          <div className="col-12 col-md-12 col-lg-4 mb-2 mb-lg-0">
            <div className="d-flex align-items-center gap-2 mb-2">
              <span className="as-brand-mark" aria-hidden="true">
                <i className="fa fa-line-chart" />
              </span>
              <h3
                className="fw-bold mb-0 fs-4"
                style={{ color: "#0F172A", letterSpacing: "-0.02em" }}
              >
                ArthSphere
              </h3>
            </div>

            <p className="small mb-2" style={{ color: "#475569", maxWidth: "300px" }}>
              Cash-Flow Intelligence &amp; Operations Platform for Indian SMBs.
            </p>

            <p className="small mb-0" style={{ color: "#64748B" }}>
              © 2026 ArthSphere.
            </p>
          </div>

          <div className="col-6 col-md-4 col-lg-2 offset-lg-1">
            <h5 className="fs-6 fw-bold mb-3" style={{ color: "#0F172A" }}>
              Company
            </h5>
            <ul className="list-unstyled d-flex flex-column gap-2 mb-0">
              <li>
                <Link to="/about">About</Link>
              </li>
              <li>
                <Link to="/product">Platform</Link>
              </li>
              <li>
                <Link to="/pricing">Pricing</Link>
              </li>
              <li>
                <Link to="/support">Support</Link>
              </li>
            </ul>
          </div>

          <div className="col-6 col-md-4 col-lg-2">
            <h5 className="fs-6 fw-bold mb-3" style={{ color: "#0F172A" }}>
              Resources
            </h5>
            <ul className="list-unstyled d-flex flex-column gap-2 mb-0">
              <li>
                <Link to="/support">Help Center &amp; FAQ</Link>
              </li>
              <li>
                <Link to="/security">Security &amp; Compliance</Link>
              </li>
              <li>
                <Link to="/privacy">Privacy Policy</Link>
              </li>
              <li>
                <Link to="/terms">Terms of Service</Link>
              </li>
            </ul>
          </div>

          <div className="col-12 col-md-4 col-lg-3">
            <h5 className="fs-6 fw-bold mb-3" style={{ color: "#0F172A" }}>
              Modules
            </h5>
            <ul className="list-unstyled d-flex flex-column gap-2 mb-0">
              <li>
                <Link to="/product">Accounts Receivable &amp; UPI</Link>
              </li>
              <li>
                <Link to="/product">Supplier Payables &amp; ITC</Link>
              </li>
              <li>
                <Link to="/product">Operating Expense AI</Link>
              </li>
              <li>
                <Link to="/pricing">13-Week Cash Runway</Link>
              </li>
            </ul>
          </div>
        </div>

        <hr className="my-4" />

        <div className="text-center">
          <small style={{ color: "#64748B" }}>
            ArthSphere is an integrated SMB financial management and cash-flow
            intelligence platform engineered with integer-paise precision and
            multi-tenant RBAC.
          </small>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
