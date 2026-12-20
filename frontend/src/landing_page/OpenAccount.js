import React from "react";

function OpenAccount() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  return (
    <section className="container py-5 my-3">
      <div
        className="rounded-4 p-4 p-md-5 text-center position-relative overflow-hidden"
        style={{
          background:
            "radial-gradient(60% 80% at 85% 20%, rgba(6, 182, 212, 0.22) 0%, transparent 70%), radial-gradient(60% 80% at 15% 80%, rgba(124, 58, 237, 0.22) 0%, transparent 70%), #0F172A",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          color: "#FFFFFF",
        }}
      >
        <h2
          className="fw-bold mb-3"
          style={{ fontSize: "clamp(1.6rem, 3vw, 2.2rem)", letterSpacing: "-0.02em" }}
        >
          Launch Your ArthSphere Workspace
        </h2>
        <p
          className="mx-auto mb-4"
          style={{ color: "#CBD5E1", maxWidth: "560px" }}
        >
          Set up your business ledger, manage customers &amp; suppliers, and
          track live liquidity in minutes.
        </p>
        <a
          href={`${dashboardUrl}/signup`}
          className="btn btn-primary fs-6 px-4 py-2"
          style={{
            borderRadius: "10px",
            minWidth: "220px",
          }}
        >
          Get Started Free
          <i className="fa fa-arrow-right ms-2" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}

export default OpenAccount;
