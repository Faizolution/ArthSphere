import React, { useState, useEffect, useCallback } from "react";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { useLedger } from "../context/LedgerContext";
import {
  formatMoney,
  formatDate,
  toDateInputValue,
  majorToMinorUnits,
  minorToMajorInput,
} from "../utils/currency";
import {
  StatusBadge,
  KpiCard,
  ModalShell,
  ConfirmModal,
  PaginationBar,
  inputStyle,
  labelStyle,
  primaryButtonStyle,
  secondaryButtonStyle,
} from "./shared/UiPrimitives";
import { TableSkeleton } from "./shared/Skeletons";
import { consumePendingQuickAction } from "../utils/quickActionStore";

const EXPENSE_CATEGORIES = [
  "RENT",
  "UTILITIES",
  "PAYROLL",
  "LOGISTICS",
  "MARKETING",
  "MAINTENANCE",
  "TAXES_AND_FEES",
  "OFFICE_SUPPLIES",
  "PROFESSIONAL_SERVICES",
  "INSURANCE",
  "MISCELLANEOUS",
];

const PAYMENT_METHODS = [
  "BANK_TRANSFER",
  "UPI",
  "CASH",
  "CHEQUE",
  "CARD",
  "OTHER",
];

const Expenses = () => {
  const { business, businessVersion } = useAuth();
  const { refreshLedger } = useLedger();
  const currency = business?.currency || "INR";
  const canWrite = Boolean(
    business?.role && ["OWNER", "ADMIN", "MEMBER"].includes(business.role)
  );
  const canCancel = Boolean(
    business?.role && ["OWNER", "ADMIN"].includes(business.role)
  );

  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    totalItems: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    description: "",
    category: "RENT",
    amountRupees: "",
    expenseDate: toDateInputValue(),
    dueDate: "",
    status: "UNPAID",
    paymentDate: toDateInputValue(),
    paymentMethod: "BANK_TRANSFER",
    reference: "",
    notes: "",
  });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Pay Modal
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({
    paymentDate: toDateInputValue(),
    paymentMethod: "BANK_TRANSFER",
    reference: "",
  });
  const [payError, setPayError] = useState("");
  const [paySubmitting, setPaySubmitting] = useState(false);

  // Cancel Confirmation Modal
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const fetchExpenses = useCallback(
    async (
      targetPage = 1,
      search = appliedSearch,
      status = statusFilter,
      category = categoryFilter
    ) => {
      setLoading(true);
      setError("");
      try {
        const params = { page: targetPage, limit: 10 };
        if (search.trim()) params.search = search.trim();
        if (status !== "ALL") params.status = status;
        if (category !== "ALL") params.category = category;

        const res = await apiClient.get("/api/operating-expenses", { params });
        setExpenses(res.data?.items || []);
        setSummary(res.data?.summary || null);
        if (res.data?.pagination) setPagination(res.data.pagination);
      } catch (err) {
        setError(
          err.response?.data?.error?.message ||
            err.message ||
            "Failed to load operating expenses."
        );
      } finally {
        setLoading(false);
      }
    },
    [appliedSearch, statusFilter, categoryFilter]
  );

  useEffect(() => {
    fetchExpenses(1, appliedSearch, statusFilter, categoryFilter);
  }, [fetchExpenses, appliedSearch, statusFilter, categoryFilter, businessVersion]);

  const openCreateModal = useCallback(() => {
    setEditingId(null);
    setFormError("");
    setFormData({
      description: "",
      category: "RENT",
      amountRupees: "",
      expenseDate: toDateInputValue(),
      dueDate: "",
      status: "UNPAID",
      paymentDate: toDateInputValue(),
      paymentMethod: "BANK_TRANSFER",
      reference: "",
      notes: "",
    });
    setFormOpen(true);
  }, []);

  useEffect(() => {
    if (!canWrite) return undefined;
    if (consumePendingQuickAction("create-expense")) {
      openCreateModal();
    }
    const onQuickAction = (e) => {
      if (e.detail?.action === "create-expense") {
        openCreateModal();
      }
    };
    window.addEventListener("arthsphere:quick-action", onQuickAction);
    return () => window.removeEventListener("arthsphere:quick-action", onQuickAction);
  }, [canWrite, openCreateModal]);

  const openEditModal = (exp) => {
    setEditingId(exp._id);
    setFormError("");
    setFormData({
      description: exp.description || "",
      category: exp.category || "MISCELLANEOUS",
      amountRupees: minorToMajorInput(exp.amount),
      expenseDate: toDateInputValue(exp.expenseDate),
      dueDate: exp.dueDate ? toDateInputValue(exp.dueDate) : "",
      status: exp.status,
      paymentDate: toDateInputValue(exp.paymentDate),
      paymentMethod: exp.paymentMethod || "BANK_TRANSFER",
      reference: exp.reference || "",
      notes: exp.notes || "",
    });
    setFormOpen(true);
  };

  const handleSaveExpense = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError("");

    if (!formData.description.trim()) {
      setFormError("Expense description is required.");
      return;
    }
    const amount = majorToMinorUnits(formData.amountRupees);
    if (!amount || amount <= 0) {
      setFormError("Expense amount must be greater than 0.");
      return;
    }

    const payload = {
      description: formData.description.trim(),
      category: formData.category,
      amount,
      currency,
      expenseDate: formData.expenseDate,
      ...(formData.dueDate ? { dueDate: formData.dueDate } : {}),
      ...(formData.reference.trim() ? { reference: formData.reference.trim() } : {}),
      ...(formData.notes.trim() ? { notes: formData.notes.trim() } : {}),
    };

    if (!editingId) {
      payload.status = formData.status;
      if (formData.status === "PAID") {
        payload.paymentDate = formData.paymentDate;
        payload.paymentMethod = formData.paymentMethod;
      }
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await apiClient.patch(`/api/operating-expenses/${editingId}`, payload);
        setBanner("Operating expense updated.");
      } else {
        await apiClient.post("/api/operating-expenses", payload);
        setBanner("Operating expense recorded.");
      }
      setFormOpen(false);
      await Promise.all([
        fetchExpenses(pagination.page, appliedSearch, statusFilter, categoryFilter),
        refreshLedger(),
      ]);
    } catch (err) {
      setFormError(
        err.response?.data?.error?.message ||
          err.message ||
          "Failed to save operating expense."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayExpense = async (e) => {
    e.preventDefault();
    if (paySubmitting || !payTarget) return;
    setPayError("");
    setPaySubmitting(true);

    try {
      await apiClient.post(`/api/operating-expenses/${payTarget._id}/pay`, {
        paymentDate: payForm.paymentDate,
        paymentMethod: payForm.paymentMethod,
        ...(payForm.reference.trim() ? { reference: payForm.reference.trim() } : {}),
      });
      setPayTarget(null);
      setBanner("Operating expense marked as PAID.");
      await Promise.all([
        fetchExpenses(pagination.page, appliedSearch, statusFilter, categoryFilter),
        refreshLedger(),
      ]);
    } catch (err) {
      setPayError(
        err.response?.data?.error?.message || "Failed to pay expense."
      );
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleCancelExpense = async (exp) => {
    setError("");
    setBanner("");
    try {
      await apiClient.post(`/api/operating-expenses/${exp._id}/cancel`);
      setBanner("Operating expense cancelled.");
      await Promise.all([
        fetchExpenses(pagination.page, appliedSearch, statusFilter, categoryFilter),
        refreshLedger(),
      ]);
    } catch (err) {
      setError(
        err.response?.data?.error?.message || "Failed to cancel expense."
      );
    }
  };

  const handleConfirmCancelExpense = async () => {
    if (!cancelTarget || cancelSubmitting) return;
    setCancelSubmitting(true);
    try {
      await handleCancelExpense(cancelTarget);
      setCancelTarget(null);
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleSuggestCategory = async () => {
    if (!formData.description.trim()) return;
    try {
      const res = await apiClient.post("/api/forecast/suggest-category", {
        description: formData.description.trim(),
      });
      if (res.data?.suggestedCategory) {
        setFormData((f) => ({ ...f, category: res.data.suggestedCategory }));
      }
    } catch (_) {
      // Non-blocking suggestion helper
    }
  };

  return (
    <div style={{ maxWidth: "1100px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
          marginBottom: "18px",
        }}
      >
        <div>
          <h2 style={{ margin: "0 0 4px 0", color: "#0F172A", fontSize: "1.35rem" }}>
            Operating Expenses
          </h2>
          <p style={{ margin: 0, color: "#64748B", fontSize: "0.85rem" }}>
            Track non-supplier overheads (rent, payroll, utilities, taxes) separately from vendor bills.
          </p>
        </div>

        {canWrite && (
          <button type="button" onClick={openCreateModal} style={primaryButtonStyle}>
            + Add Expense
          </button>
        )}
      </div>

      {summary && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "18px" }}>
          <KpiCard
            label={`Paid Outflows (${summary.paidCount || 0})`}
            value={formatMoney(summary.totalPaidPaise || 0, currency)}
            tone="neutral"
          />
          <KpiCard
            label={`Unpaid Obligations (${summary.unpaidCount || 0})`}
            value={formatMoney(summary.totalUnpaidPaise || 0, currency)}
            tone="warning"
          />
          <KpiCard
            label={`Overdue Unpaid (${summary.overdueCount || 0})`}
            value={formatMoney(summary.overdueUnpaidPaise || 0, currency)}
            tone={summary.overdueCount > 0 ? "danger" : "neutral"}
          />
        </div>
      )}

      {banner && (
        <div
          style={{
            padding: "10px 14px",
            marginBottom: "14px",
            backgroundColor: "#ECFDF5",
            border: "1px solid #A7F3D0",
            color: "#065F46",
            borderRadius: "6px",
            fontSize: "0.84rem",
          }}
        >
          {banner}
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            padding: "10px 14px",
            marginBottom: "14px",
            backgroundColor: "#FEF2F2",
            border: "1px solid #FECACA",
            color: "#991B1B",
            borderRadius: "6px",
            fontSize: "0.84rem",
          }}
        >
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAppliedSearch(searchInput.trim());
        }}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "10px",
          marginBottom: "16px",
          alignItems: "center",
        }}
      >
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search description or reference..."
          style={{ ...inputStyle, maxWidth: "250px" }}
        />
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          style={{ ...inputStyle, width: "auto" }}
        >
          <option value="ALL">All Categories</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ ...inputStyle, width: "auto" }}
        >
          <option value="ALL">All Statuses</option>
          <option value="UNPAID">Unpaid</option>
          <option value="PAID">Paid</option>
          <option value="OVERDUE">Overdue</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <button type="submit" style={primaryButtonStyle}>
          Search
        </button>
      </form>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : expenses.length === 0 ? (
        <div
          className="as-card"
          style={{
            padding: "36px",
            textAlign: "center",
            color: "var(--as-text-muted)",
          }}
        >
          No operating expenses found.
        </div>
      ) : (
        <div className="as-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Description</th>
                <th>Category</th>
                <th>Expense / Due Date</th>
                <th>Status</th>
                <th className="is-numeric">Amount</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((exp) => (
                <tr key={exp._id}>
                  <td style={{ fontWeight: 500, color: "var(--as-text)" }}>
                    {exp.description}
                    {exp.reference && (
                      <div style={{ fontSize: "0.74rem", color: "var(--as-text-muted)" }}>
                        Ref: {exp.reference}
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: "0.78rem" }}>{exp.category}</td>
                  <td style={{ fontSize: "0.78rem", color: "var(--as-text-muted)" }}>
                    {formatDate(exp.expenseDate)}
                    {exp.dueDate ? ` (Due: ${formatDate(exp.dueDate)})` : ""}
                  </td>
                  <td>
                    <StatusBadge status={exp.status} isOverdue={exp.isOverdue} />
                  </td>
                  <td className="is-numeric" style={{ fontWeight: 600 }}>
                    {formatMoney(exp.amount, exp.currency)}
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <div style={{ display: "inline-flex", gap: "6px" }}>
                      {canWrite && exp.status === "UNPAID" && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(exp)}
                            style={{
                              ...secondaryButtonStyle,
                              padding: "4px 8px",
                              fontSize: "0.75rem",
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPayError("");
                              setPayTarget(exp);
                              setPayForm({
                                paymentDate: toDateInputValue(),
                                paymentMethod: "BANK_TRANSFER",
                                reference: "",
                              });
                            }}
                            style={{
                              ...primaryButtonStyle,
                              background: "#059669",
                              padding: "4px 8px",
                              fontSize: "0.75rem",
                            }}
                          >
                            Mark Paid
                          </button>
                        </>
                      )}
                      {canCancel && exp.status === "UNPAID" && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(exp)}
                          style={{
                            ...secondaryButtonStyle,
                            color: "var(--as-danger)",
                            borderColor: "var(--as-danger-border)",
                            padding: "4px 8px",
                            fontSize: "0.75rem",
                          }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PaginationBar
        pagination={pagination}
        onPageChange={(nextPage) =>
          fetchExpenses(nextPage, appliedSearch, statusFilter, categoryFilter)
        }
      />

      {formOpen && (
        <ModalShell
          title={editingId ? "Edit Operating Expense" : "Add Operating Expense"}
          onClose={() => setFormOpen(false)}
          disableClose={submitting}
          maxWidth="540px"
        >
          <form onSubmit={handleSaveExpense}>
            {formError && (
              <div
                role="alert"
                style={{
                  padding: "8px 12px",
                  marginBottom: "12px",
                  backgroundColor: "#FEF2F2",
                  border: "1px solid #FECACA",
                  color: "#991B1B",
                  borderRadius: "4px",
                  fontSize: "0.82rem",
                }}
              >
                {formError}
              </div>
            )}

            <div style={{ marginBottom: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label style={labelStyle}>Description *</label>
                <button
                  type="button"
                  onClick={handleSuggestCategory}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#2563EB",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Auto-Categorize (AI)
                </button>
              </div>
              <input
                type="text"
                value={formData.description}
                onChange={(e) =>
                  setFormData((f) => ({ ...f, description: e.target.value }))
                }
                placeholder="e.g. Warehouse Rent December"
                style={inputStyle}
              />
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "10px",
                marginBottom: "10px",
              }}
            >
              <div>
                <label style={labelStyle}>Category *</label>
                <select
                  value={formData.category}
                  onChange={(e) =>
                    setFormData((f) => ({ ...f, category: e.target.value }))
                  }
                  style={inputStyle}
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Amount (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={formData.amountRupees}
                  onChange={(e) =>
                    setFormData((f) => ({ ...f, amountRupees: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "10px",
                marginBottom: "10px",
              }}
            >
              <div>
                <label style={labelStyle}>Expense Date *</label>
                <input
                  type="date"
                  value={formData.expenseDate}
                  onChange={(e) =>
                    setFormData((f) => ({ ...f, expenseDate: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Due Date (Optional)</label>
                <input
                  type="date"
                  value={formData.dueDate}
                  onChange={(e) =>
                    setFormData((f) => ({ ...f, dueDate: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
            </div>

            {!editingId && (
              <div style={{ marginBottom: "10px" }}>
                <label style={labelStyle}>Initial Status</label>
                <select
                  value={formData.status}
                  onChange={(e) =>
                    setFormData((f) => ({ ...f, status: e.target.value }))
                  }
                  style={inputStyle}
                >
                  <option value="UNPAID">UNPAID (Obligation)</option>
                  <option value="PAID">PAID (Settled Cash Outflow)</option>
                </select>
              </div>
            )}

            {!editingId && formData.status === "PAID" && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "10px",
                  marginBottom: "10px",
                }}
              >
                <div>
                  <label style={labelStyle}>Payment Date *</label>
                  <input
                    type="date"
                    value={formData.paymentDate}
                    onChange={(e) =>
                      setFormData((f) => ({ ...f, paymentDate: e.target.value }))
                    }
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Method</label>
                  <select
                    value={formData.paymentMethod}
                    onChange={(e) =>
                      setFormData((f) => ({
                        ...f,
                        paymentMethod: e.target.value,
                      }))
                    }
                    style={inputStyle}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div style={{ marginBottom: "14px" }}>
              <label style={labelStyle}>Reference</label>
              <input
                type="text"
                value={formData.reference}
                onChange={(e) =>
                  setFormData((f) => ({ ...f, reference: e.target.value }))
                }
                style={inputStyle}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                style={secondaryButtonStyle}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={primaryButtonStyle}
              >
                {submitting ? "Saving..." : "Save Expense"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {payTarget && (
        <ModalShell
          title={`Mark Expense Paid — ${payTarget.description}`}
          onClose={() => setPayTarget(null)}
          disableClose={paySubmitting}
          maxWidth="440px"
        >
          <form onSubmit={handlePayExpense}>
            {payError && (
              <div
                role="alert"
                style={{
                  padding: "8px 12px",
                  marginBottom: "12px",
                  backgroundColor: "#FEF2F2",
                  border: "1px solid #FECACA",
                  color: "#991B1B",
                  borderRadius: "4px",
                  fontSize: "0.82rem",
                }}
              >
                {payError}
              </div>
            )}

            <div style={{ marginBottom: "10px" }}>
              <label style={labelStyle}>Payment Date *</label>
              <input
                type="date"
                value={payForm.paymentDate}
                onChange={(e) =>
                  setPayForm((f) => ({ ...f, paymentDate: e.target.value }))
                }
                style={inputStyle}
              />
            </div>
            <div style={{ marginBottom: "10px" }}>
              <label style={labelStyle}>Payment Method</label>
              <select
                value={payForm.paymentMethod}
                onChange={(e) =>
                  setPayForm((f) => ({ ...f, paymentMethod: e.target.value }))
                }
                style={inputStyle}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ marginBottom: "14px" }}>
              <label style={labelStyle}>Reference</label>
              <input
                type="text"
                value={payForm.reference}
                onChange={(e) =>
                  setPayForm((f) => ({ ...f, reference: e.target.value }))
                }
                style={inputStyle}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                style={secondaryButtonStyle}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paySubmitting}
                style={{ ...primaryButtonStyle, background: "#059669" }}
              >
                {paySubmitting ? "Saving..." : "Confirm Paid"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel Operating Expense?"
        description={`Cancelling "${
          cancelTarget?.description || "this expense"
        }" removes it from unpaid payables and working-capital totals. This action cannot be undone.`}
        confirmLabel="Confirm Cancel"
        cancelLabel="Keep Expense"
        loading={cancelSubmitting}
        onCancel={() => {
          if (!cancelSubmitting) setCancelTarget(null);
        }}
        onConfirm={handleConfirmCancelExpense}
      />
    </div>
  );
};

export default Expenses;
