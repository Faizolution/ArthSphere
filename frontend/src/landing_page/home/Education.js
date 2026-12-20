import React from "react";
import { Link } from "react-router-dom";

function Education() {
  return (
    <div className="container mt-5">
      <div className="row align-items-center">
        <div
          className="col-12 col-md-6 mb-4 mb-md-0 text-center position-relative"
          style={{ zIndex: 1 }}
        >
          <img
            src="images/arthsphere-playbook.svg"
            alt="Working Capital Playbooks"
            className="img-fluid rounded"
            style={{ maxWidth: "460px", width: "100%", height: "auto" }}
          />
        </div>

        <div
          className="col-12 col-md-6 position-relative"
          style={{ zIndex: 2 }}
        >
          <h1 className="mb-3 fs-2">Practical Cash-Flow Playbooks</h1>
          <p className="text-muted">
            Learn how wholesalers and service businesses shorten Days Sales
            Outstanding (DSO), track Input Tax Credit (ITC), and maintain
            healthy cash buffers.
          </p>
          <Link
            to="/about"
            style={{ textDecoration: "none", whiteSpace: "nowrap" }}
          >
            Our Architecture{" "}
            <i className="fa fa-long-arrow-right" aria-hidden="true"></i>
          </Link>

          <p className="mt-4 text-muted">
            Need help configuring GSTINs, team roles, or opening balances? Visit
            our support desk for step-by-step guidance.
          </p>
          <Link
            to="/support"
            style={{ textDecoration: "none", whiteSpace: "nowrap" }}
          >
            Support Center{" "}
            <i className="fa fa-long-arrow-right" aria-hidden="true"></i>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default Education;
