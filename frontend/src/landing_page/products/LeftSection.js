import React from "react";

function LeftSection({
  imageURL,
  productName,
  productDescription,
  tryDemo,
  learnMore,
  highlights = ["Web Terminal", "REST & SSE API", "Audit Ready"],
}) {
  return (
    <section className="container py-4 py-lg-5">
      <div className="row g-4 g-lg-5 align-items-center">
        <div className="col-12 col-lg-6 text-center">
          <div
            className="bg-white border rounded-4 shadow-sm p-3 mx-auto"
            style={{ maxWidth: "540px" }}
          >
            <img
              src={imageURL}
              alt={productName}
              className="img-fluid w-100 rounded-3"
              style={{ height: "auto" }}
            />
          </div>
        </div>
        <div className="col-12 col-lg-6">
          <h2 className="fw-bold mb-3" style={{ color: "#0F172A" }}>
            {productName}
          </h2>
          <p className="mb-4" style={{ color: "#475569", lineHeight: 1.7 }}>
            {productDescription}
          </p>
          <div className="d-flex flex-wrap gap-4 mb-3">
            <a
              href={tryDemo}
              className="text-decoration-none fw-semibold"
              style={{ color: "#4F46E5" }}
            >
              Open Terminal{" "}
              <i className="fa fa-long-arrow-right ms-1" aria-hidden="true" />
            </a>
            <a
              href={learnMore}
              className="text-decoration-none fw-semibold"
              style={{ color: "#0F172A" }}
            >
              Get Started{" "}
              <i className="fa fa-long-arrow-right ms-1" aria-hidden="true" />
            </a>
          </div>
          <div className="d-flex gap-2 flex-wrap">
            {highlights.map((tag) => (
              <span
                key={tag}
                className="badge bg-light text-dark border px-3 py-2 fw-semibold"
              >
                <i
                  className="fa fa-check me-1"
                  style={{ color: "#4F46E5" }}
                  aria-hidden="true"
                />
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default LeftSection;
