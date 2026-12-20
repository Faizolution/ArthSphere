import React, { useEffect } from "react";

function Signup() {
  const dashboardUrl =
    process.env.REACT_APP_DASHBOARD_URL || "http://localhost:3001";

  useEffect(() => {
    // Automatically redirect to the dedicated dashboard signup portal
    window.location.href = `${dashboardUrl}/signup`;
  }, [dashboardUrl]);

  return (
    <div className="container mt-5 mb-5 text-center py-5">
      <div
        className="card shadow-sm p-4 mx-auto border-0"
        style={{
          maxWidth: "460px",
          borderRadius: "8px",
          border: "1px solid #E2E8F0",
        }}
      >
        <h2 className="fw-bold mb-3 text-dark">Redirecting to Secure Portal...</h2>
        <p className="text-muted mb-4">
          Registration and account creation are managed directly within the
          ArthSphere Business Terminal.
        </p>
        <a
          href={`${dashboardUrl}/signup`}
          className="btn btn-primary py-2 px-4 fw-semibold"
        >
          Open Registration Portal
        </a>
      </div>
    </div>
  );
}

export default Signup;