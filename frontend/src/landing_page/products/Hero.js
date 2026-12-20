import React from "react";
import { Link } from "react-router-dom";

function Hero() {
  return (
    <div className="container">
      <div className="text-center mt-5 p-3">
        <h1>Platform Architecture</h1>
        <h3 className="text-muted mt-3 fs-4">
          Sleek, auditable financial workflows built for small wholesalers and
          service businesses
        </h3>
        <p className="mt-3">
          Review{" "}
          <Link to="/pricing" style={{ textDecoration: "none" }}>
            Workspace Plans{" "}
            <i className="fa fa-long-arrow-right" aria-hidden="true"></i>
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Hero;
