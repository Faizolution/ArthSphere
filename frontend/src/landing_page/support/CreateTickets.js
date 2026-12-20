import React, { useState } from "react";
import { Link } from "react-router-dom";

const HELP_ARTICLES = [
  {
    id: "opening-cash",
    category: "Workspace & Onboarding",
    title: "How do I configure opening cash balance and safety threshold?",
    summary:
      "Open Workspace Settings in the Terminal to set your opening cash in INR (stored internally as exact integer paise) and a minimum liquidity floor. Whenever projected or live cash drops below that floor, ArthSphere flags a warning across the TopBar and 13-week forecast.",
    linkTo: "/product",
    linkLabel: "View Terminal Overview",
  },
  {
    id: "rbac-roles",
    category: "Workspace & Onboarding",
    title: "How do multi-business workspaces and RBAC roles work?",
    summary:
      "Every user can belong to multiple businesses with independent roles: OWNER (full org & billing control), ADMIN (settings, members, audit log), MEMBER (create/edit invoices, bills, expenses, reconciliation), and VIEWER (read-only financial visibility).",
    linkTo: "/security",
    linkLabel: "Review RBAC Security",
  },
  {
    id: "upi-qr",
    category: "Invoices & Receivables",
    title: "How does NPCI UPI QR embedding on GST invoice PDFs work?",
    summary:
      "Once your Business UPI VPA is saved in Settings, every issued or partially paid invoice generates a downloadable GST-ready PDF containing an exact-amount NPCI upi://pay QR code alongside CGST+SGST or IGST tax splits.",
    linkTo: "/product",
    linkLabel: "Explore Invoicing",
  },
  {
    id: "gstin-itc",
    category: "Bills, Expenses & GST",
    title: "How are Output GST and Input Tax Credit (ITC) calculated?",
    summary:
      "Issued sales invoices contribute to Output GST, while verified supplier bills contribute to Input Tax Credit (ITC). The Reports > GST Output vs ITC tab computes net GST payable or ITC carry-forward for your GST-20th filing obligation.",
    linkTo: "/pricing",
    linkLabel: "Compare Plans",
  },
  {
    id: "csv-recon",
    category: "Bills, Expenses & GST",
    title: "How does Bank CSV Reconciliation match payments without duplicates?",
    summary:
      "Upload a bank statement CSV in Automation & CSV to preview candidate invoice and supplier bill matches. Committing uses idempotency keys and atomic MongoDB transactions so statements can never double-settle a receipt.",
    linkTo: "/security",
    linkLabel: "Audit & ACID Guarantees",
  },
  {
    id: "ml-forecast",
    category: "Cash Intelligence",
    title: "How does the 13-Week ML Cash Runway Forecast work?",
    summary:
      "The Python FastAPI ML service combines open receivables, historical customer payment delays, supplier bills, recurring rules, and GST-20th tax outflows to project P10/P50/P90 weekly cash bands and simulate What-If scenarios.",
    linkTo: "/product",
    linkLabel: "Explore Intelligence",
  },
];

function CreateTickets({ searchQuery = "" }) {
  const [openId, setOpenId] = useState("opening-cash");
  const [ticketForm, setTicketForm] = useState({
    name: "",
    email: "",
    topic: "Onboarding & Setup",
    message: "",
  });
  const [ticketError, setTicketError] = useState("");
  const [ticketSubmitted, setTicketSubmitted] = useState(false);

  const q = searchQuery.trim().toLowerCase();
  const filteredArticles = q
    ? HELP_ARTICLES.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q)
      )
    : HELP_ARTICLES;

  const handleSubmitTicket = (e) => {
    e.preventDefault();
    setTicketError("");
    setTicketSubmitted(false);

    if (!ticketForm.name.trim() || !ticketForm.email.trim() || !ticketForm.message.trim()) {
      setTicketError("Please fill in your name, email address, and inquiry details.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ticketForm.email.trim())) {
      setTicketError("Please enter a valid business email address.");
      return;
    }

    setTicketSubmitted(true);
    setTicketForm({
      name: "",
      email: "",
      topic: "Onboarding & Setup",
      message: "",
    });
  };

  return (
    <div className="container py-4 py-lg-5">
      <div className="row g-4 align-items-start">
        <div className="col-12 col-lg-7">
          <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <h2 className="fs-3 fw-bold mb-0 text-dark">
              Frequently Asked Questions
            </h2>
            <span className="text-muted small">
              Showing {filteredArticles.length} of {HELP_ARTICLES.length} guides
            </span>
          </div>

          {filteredArticles.length === 0 ? (
            <div className="alert alert-light border">
              No help articles matched &ldquo;{searchQuery}&rdquo;. Try searching
              for <strong>GSTIN</strong>, <strong>UPI</strong>,{" "}
              <strong>RBAC</strong>, or submit an inquiry on the right.
            </div>
          ) : (
            <div className="d-flex flex-column gap-3">
              {filteredArticles.map((article) => {
                const isOpen = openId === article.id;
                return (
                  <div
                    key={article.id}
                    className="border rounded-3 bg-white shadow-sm"
                  >
                    <button
                      type="button"
                      className="btn w-100 text-start p-3 d-flex justify-content-between align-items-center"
                      aria-expanded={isOpen}
                      onClick={() => setOpenId(isOpen ? null : article.id)}
                      style={{ whiteSpace: "normal" }}
                    >
                      <div>
                        <div className="small text-primary fw-semibold mb-1">
                          {article.category}
                        </div>
                        <div className="fw-semibold text-dark">
                          {article.title}
                        </div>
                      </div>
                      <i
                        className={`fa ${
                          isOpen ? "fa-chevron-up" : "fa-chevron-down"
                        } text-muted ms-3`}
                        aria-hidden="true"
                      ></i>
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-3 pt-1 border-top text-muted small">
                        <p className="mb-2 mt-2" style={{ lineHeight: "1.65" }}>
                          {article.summary}
                        </p>
                        <Link
                          to={article.linkTo}
                          className="text-decoration-none fw-semibold"
                        >
                          {article.linkLabel}{" "}
                          <i
                            className="fa fa-long-arrow-right ms-1"
                            aria-hidden="true"
                          ></i>
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="col-12 col-lg-5">
          <div className="card border shadow-sm p-3 p-md-4" style={{ borderRadius: "14px" }}>
            <h3 className="fs-4 fw-bold text-dark mb-2">Contact Support</h3>
            <p className="text-muted small mb-4">
              Need help with workspace deployment, GST configuration, or custom
              reconciliation workflows? Send us a note.
            </p>

            {ticketError && (
              <div className="alert alert-danger py-2 small" role="alert">
                {ticketError}
              </div>
            )}

            {ticketSubmitted && (
              <div className="alert alert-success py-2 small" role="status">
                Inquiry recorded! Our onboarding team will respond to your email
                within 1 business day.
              </div>
            )}

            <form onSubmit={handleSubmitTicket} noValidate>
              <div className="mb-3">
                <label className="form-label small fw-semibold" htmlFor="sup-name">
                  Full Name
                </label>
                <input
                  id="sup-name"
                  type="text"
                  className="form-control"
                  value={ticketForm.name}
                  onChange={(e) =>
                    setTicketForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="Rohan Kulkarni"
                />
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold" htmlFor="sup-email">
                  Business Email
                </label>
                <input
                  id="sup-email"
                  type="email"
                  className="form-control"
                  value={ticketForm.email}
                  onChange={(e) =>
                    setTicketForm((f) => ({ ...f, email: e.target.value }))
                  }
                  placeholder="finance@company.in"
                />
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold" htmlFor="sup-topic">
                  Topic
                </label>
                <select
                  id="sup-topic"
                  className="form-select"
                  value={ticketForm.topic}
                  onChange={(e) =>
                    setTicketForm((f) => ({ ...f, topic: e.target.value }))
                  }
                >
                  <option>Onboarding &amp; Setup</option>
                  <option>GST Invoices &amp; UPI QR</option>
                  <option>Bank Reconciliation &amp; AA</option>
                  <option>Enterprise / Scale Deployment</option>
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold" htmlFor="sup-msg">
                  Message
                </label>
                <textarea
                  id="sup-msg"
                  rows="3"
                  className="form-control"
                  value={ticketForm.message}
                  onChange={(e) =>
                    setTicketForm((f) => ({ ...f, message: e.target.value }))
                  }
                  placeholder="Describe how we can help your business..."
                />
              </div>

              <button type="submit" className="btn btn-primary w-100 fw-semibold">
                Submit Support Request
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CreateTickets;
