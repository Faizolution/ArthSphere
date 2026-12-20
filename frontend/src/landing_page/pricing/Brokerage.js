import React from "react";
import { Link } from "react-router-dom";

function Brokerage() {
  return (
    <div className="container">
      <div className="row p-5 mt-5 text-center border-top">
        <div className="col-md-8 p-4">
          <Link to="/product" style={{ textDecoration: "none" }}>
            <h3 className="fs-5 text-center">Included in Every Workspace</h3>
          </Link>

          <ul
            className="text-muted fs-6"
            style={{ textAlign: "left", lineHeight: "2.2" }}
          >
            <li>Exact 64-bit integer paise arithmetic across all ledgers.</li>
            <li>GSTIN validation for Indian customers, suppliers, and businesses.</li>
            <li>Idempotent partial and full payment recording with ACID safety.</li>
            <li>Automatic AR &amp; AP aging buckets (Current, 1–30, 31–60, 61+ days).</li>
            <li>Output GST vs. Input Tax Credit (ITC) net tax visibility.</li>
            <li>Immutable audit log across authentication, RBAC, and ledger events.</li>
          </ul>
        </div>

        <div className="col-md-4 p-4">
          <Link to="/support" style={{ textDecoration: "none" }}>
            <h3 className="fs-5">Need a Custom Deployment?</h3>
          </Link>
          <p className="text-muted mt-2">
            Reach out via our support portal for dedicated cloud or multi-branch
            onboarding.
          </p>
        </div>
      </div>
    </div>
  );
}

export default Brokerage;
