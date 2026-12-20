import React from "react";
import { Link } from "react-router-dom";

function NotFound() {
  return (
    <div className="container py-5 my-5 text-center">
      <div className="mx-auto" style={{ maxWidth: "480px" }}>
        <span className="badge bg-primary bg-opacity-10 text-primary px-3 py-2 rounded-pill mb-3 fw-semibold">
          Error 404
        </span>
        <h1 className="display-5 fw-bold text-dark">Page Not Found</h1>
        <p className="text-muted mt-3 mb-4">
          The page you are looking for does not exist or may have moved.
        </p>
        <div className="d-flex justify-content-center gap-3 flex-wrap">
          <Link to="/" className="btn btn-primary px-4">
            Back to Home
          </Link>
          <Link to="/support" className="btn btn-outline-secondary px-4">
            Visit Support
          </Link>
        </div>
      </div>
    </div>
  );
}

export default NotFound;
