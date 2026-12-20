import React from "react";
import { Link } from "react-router-dom";

function Team() {
  return (
    <section className="as-section-slate py-4 py-lg-5">
      <div className="container py-2 py-lg-3">
        <div className="text-center mb-4 mb-lg-5">
          <span className="as-eyebrow mb-2">
            <span className="as-eyebrow-dot" aria-hidden="true" />
            <span>System Architecture</span>
          </span>
          <h2
            className="fw-bold mb-0"
            style={{
              fontSize: "clamp(1.55rem, 2.8vw, 2.15rem)",
              letterSpacing: "-0.025em",
              color: "#0F172A",
            }}
          >
            Engineering &amp; Architecture
          </h2>
        </div>

        <div className="row g-4 g-lg-5 align-items-center">
          <div className="col-12 col-lg-6 text-center">
            <div
              className="bg-white border rounded-4 shadow-sm p-3 p-md-4 mx-auto"
              style={{ maxWidth: "560px" }}
            >
              <img
                src="images/arthsphere-architecture.svg"
                alt="ArthSphere Terminal Architecture"
                className="img-fluid w-100 rounded-3"
                style={{ height: "auto" }}
              />
              <div className="mt-3 pt-3 border-top">
                <h3 className="fs-5 fw-bold mb-1" style={{ color: "#0F172A" }}>
                  ArthSphere Engineering
                </h3>
                <p className="small fw-semibold mb-0" style={{ color: "#4F46E5" }}>
                  Financial Operations &amp; Risk Intelligence
                </p>
              </div>
            </div>
          </div>

          <div className="col-12 col-lg-6">
            <div className="p-2 p-md-3">
              <p className="mb-3" style={{ color: "#334155", lineHeight: 1.75 }}>
                ArthSphere is designed around deterministic financial accounting
                invariants, multi-tenant business isolation, and scalable REST API
                engineering.
              </p>
              <p className="mb-4" style={{ color: "#475569", lineHeight: 1.75 }}>
                From GSTIN-validated party directories to atomic payment receipts
                and working-capital aging summaries, every module is verified with
                automated integration tests.
              </p>
              <div className="d-flex flex-wrap gap-2">
                <Link
                  to="/product"
                  className="btn btn-primary btn-sm px-3 py-2 fw-semibold"
                  style={{ borderRadius: "8px" }}
                >
                  Platform Capabilities
                </Link>
                <Link
                  to="/security"
                  className="btn btn-outline-primary btn-sm px-3 py-2 fw-semibold"
                  style={{ borderRadius: "8px" }}
                >
                  Security &amp; Compliance
                </Link>
                <Link
                  to="/support"
                  className="btn btn-outline-primary btn-sm px-3 py-2 fw-semibold"
                  style={{ borderRadius: "8px" }}
                >
                  Contact Support
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default Team;
