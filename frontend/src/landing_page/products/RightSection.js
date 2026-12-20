import React from "react";

function RightSection({
  imageURL,
  productName,
  productDescription,
  learnMore,
}) {
  return (
    <section className="as-section-slate py-4 py-lg-5">
      <div className="container">
        <div className="row g-4 g-lg-5 align-items-center">
          <div className="col-12 col-lg-6 order-2 order-lg-1">
            <h2 className="fw-bold mb-3" style={{ color: "#0F172A" }}>
              {productName}
            </h2>
            <p className="mb-3" style={{ color: "#475569", lineHeight: 1.7 }}>
              {productDescription}
            </p>
            <div>
              <a
                href={learnMore}
                className="text-decoration-none fw-semibold"
                style={{ color: "#4F46E5" }}
              >
                Explore Module{" "}
                <i className="fa fa-long-arrow-right ms-1" aria-hidden="true" />
              </a>
            </div>
          </div>
          <div className="col-12 col-lg-6 order-1 order-lg-2 text-center">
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
        </div>
      </div>
    </section>
  );
}

export default RightSection;
