import React, { useState, useEffect, useCallback, useMemo } from "react";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { useLedger } from "../context/LedgerContext";
import {
  formatMoney,
  formatDate,
  toDateInputValue,
  majorToMinorUnits,
  minorToMajorInput,
  generateIdempotencyKey,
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

const PAYMENT_METHODS = [
  "UPI",
  "BANK_TRANSFER",
  "CASH",
  "CHEQUE",
  "CARD",
  "OTHER",
];

const EMPTY_LINE_ITEM = {
  description: "",
  quantity: "1",
  unitPriceRupees: "",
  hsnSac: "",
};

/**
 * Shared parameterized ledger view powering both Invoices (Accounts Receivable)
 * and Supplier Bills (Accounts Payable) without duplicating form, payment, or pagination logic.
 */
const DocumentLedgerView = ({
  mode = "invoice", // "invoice" | "supplierBill"
  title,
  subtitle,
  endpoint,
  partyEndpoint,
  partyFieldName,
  partyLabel,
  numberFieldName,
  numberLabel,
  activeStatusValue, // "ISSUED" | "RECEIVED"
  activeStatusActionLabel, // "Issue Invoice" | "Mark Received"
  activeStatusEndpointSuffix, // "issue" | "receive"
  settledLabel, // "Collected" | "Paid"
  paymentButtonLabel, // "Record Receipt" | "Record Payment"
  supportsDiscount = false,
}) => {
  const { business, businessVersion } = useAuth();
  const { refreshLedger } = useLedger();
  const currency = business?.currency || "INR";
  const canWrite = Boolean(
    business?.role && ["OWNER", "ADMIN", "MEMBER"].includes(business.role)
  );
  const canCancel = Boolean(
    business?.role && ["OWNER", "ADMIN"].includes(business.role)
  );

  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [parties, setParties] = useState([]);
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
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [banner, setBanner] = useState("");

  // Create / Edit Draft Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formState, setFormState] = useState({
    partyId: "",
    docNumber: "",
    issueDate: toDateInputValue(),
    dueDate: toDateInputValue(new Date(Date.now() + 14 * 86400000)),
    taxRupees: "0.00",
    discountRupees: "0.00",
    status: activeStatusValue,
    notes: "",
    lineItems: [{ ...EMPTY_LINE_ITEM }],
  });
  const [formError, setFormError] = useState("");
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Detail & Payment Modal
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentForm, setPaymentForm] = useState({
    amountRupees: "",
    paymentDate: toDateInputValue(),
    method: "UPI",
    reference: "",
    notes: "",
  });
  const [paymentError, setPaymentError] = useState("");
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);

  // Cancel Confirmation Modal
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const fetchParties = useCallback(async () => {
    try {
      const res = await apiClient.get(partyEndpoint, {
        params: { limit: 100, isActive: "true" },
      });
      const items = res.data?.items || res.data?.customers || res.data?.suppliers || [];
      setParties(Array.isArray(items) ? items : []);
    } catch (_) {
      setParties([]);
    }
  }, [partyEndpoint]);

  const fetchDocuments = useCallback(
    async (targetPage = 1, search = appliedSearch, status = statusFilter) => {
      setLoading(true);
      setListError("");
      try {
        const params = { page: targetPage, limit: 10 };
        if (search.trim()) params.search = search.trim();
        if (status && status !== "ALL") params.status = status;

        const res = await apiClient.get(endpoint, { params });
        const data = res.data || {};
        const items =
          data.items || data.invoices || data.supplierBills || [];
        setRecords(Array.isArray(items) ? items : []);
        setSummary(data.summary || null);
        if (data.pagination) setPagination(data.pagination);
      } catch (err) {
        setListError(
          err.response?.data?.error?.message ||
            err.message ||
            `Failed to load ${title.toLowerCase()}.`
        );
      } finally {
        setLoading(false);
      }
    },
    [endpoint, appliedSearch, statusFilter, title]
  );

  useEffect(() => {
    fetchParties();
  }, [fetchParties, businessVersion]);

  useEffect(() => {
    if (formOpen && !editingId && !formState.partyId && parties.length > 0) {
      setFormState((s) => ({ ...s, partyId: parties[0]._id }));
    }
  }, [formOpen, editingId, formState.partyId, parties]);

  useEffect(() => {
    fetchDocuments(1, appliedSearch, statusFilter);
  }, [fetchDocuments, appliedSearch, statusFilter, businessVersion]);

  const liveTotals = useMemo(() => {
    let subtotalPaise = 0;
    for (const item of formState.lineItems) {
      const qty = Number(item.quantity);
      const unitPaise = majorToMinorUnits(item.unitPriceRupees);
      if (Number.isFinite(qty) && qty > 0 && unitPaise !== null) {
        subtotalPaise += Math.round(qty * unitPaise);
      }
    }
    const taxPaise = majorToMinorUnits(formState.taxRupees) || 0;
    const discountPaise = supportsDiscount
      ? majorToMinorUnits(formState.discountRupees) || 0
      : 0;
    return {
      subtotalPaise,
      taxPaise,
      discountPaise,
      totalPaise: Math.max(0, subtotalPaise - discountPaise + taxPaise),
    };
  }, [formState, supportsDiscount]);

  const openCreateModal = useCallback(() => {
    setEditingId(null);
    setFormError("");
    setFormState({
      partyId: parties[0]?._id || "",
      docNumber: "",
      issueDate: toDateInputValue(),
      dueDate: toDateInputValue(new Date(Date.now() + 14 * 86400000)),
      taxRupees: "0.00",
      discountRupees: "0.00",
      status: activeStatusValue,
      notes: "",
      lineItems: [{ ...EMPTY_LINE_ITEM }],
    });
    setFormOpen(true);
  }, [parties, activeStatusValue]);

  useEffect(() => {
    if (mode !== "invoice" || !canWrite) return undefined;
    if (consumePendingQuickAction("create-invoice")) {
      openCreateModal();
    }
    const onQuickAction = (e) => {
      if (e.detail?.action === "create-invoice") {
        openCreateModal();
      }
    };
    window.addEventListener("arthsphere:quick-action", onQuickAction);
    return () => window.removeEventListener("arthsphere:quick-action", onQuickAction);
  }, [mode, canWrite, openCreateModal]);

  const openEditDraftModal = (doc) => {
    setEditingId(doc._id);
    setFormError("");
    setFormState({
      partyId: String(doc[partyFieldName] || ""),
      docNumber: doc[numberFieldName] || "",
      issueDate: toDateInputValue(doc.issueDate),
      dueDate: toDateInputValue(doc.dueDate),
      taxRupees: minorToMajorInput(doc.taxAmount),
      discountRupees: minorToMajorInput(doc.discountAmount || 0),
      status: "DRAFT",
      notes: doc.notes || "",
      lineItems: (doc.lineItems || []).map((li) => ({
        description: li.description || "",
        quantity: String(li.quantity || 1),
        unitPriceRupees: minorToMajorInput(li.unitPrice),
        hsnSac: li.hsnSac || "",
      })),
    });
    setFormOpen(true);
  };

  const handleSaveDocument = async (e) => {
    e.preventDefault();
    if (formSubmitting) return;
    setFormError("");

    if (!formState.partyId) {
      setFormError(`Please select an active ${partyLabel.toLowerCase()}.`);
      return;
    }
    if (mode === "invoice" && !formState.docNumber.trim()) {
      setFormError(`${numberLabel} is required.`);
      return;
    }

    const parsedItems = [];
    for (let i = 0; i < formState.lineItems.length; i++) {
      const li = formState.lineItems[i];
      const qty = Number(li.quantity);
      const unitPrice = majorToMinorUnits(li.unitPriceRupees);
      if (!li.description.trim()) {
        setFormError(`Line item ${i + 1}: description is required.`);
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError(`Line item ${i + 1}: quantity must be greater than 0.`);
        return;
      }
      if (unitPrice === null) {
        setFormError(`Line item ${i + 1}: valid unit price is required.`);
        return;
      }
      parsedItems.push({
        description: li.description.trim(),
        quantity: qty,
        unitPrice,
        ...(li.hsnSac.trim() ? { hsnSac: li.hsnSac.trim() } : {}),
      });
    }

    const taxAmount = majorToMinorUnits(formState.taxRupees);
    if (taxAmount === null) {
      setFormError("Tax amount must be a valid non-negative number.");
      return;
    }

    const payload = {
      [partyFieldName]: formState.partyId,
      ...(formState.docNumber.trim()
        ? { [numberFieldName]: formState.docNumber.trim() }
        : {}),
      issueDate: formState.issueDate,
      dueDate: formState.dueDate,
      currency,
      lineItems: parsedItems,
      taxAmount,
      ...(formState.notes.trim() ? { notes: formState.notes.trim() } : {}),
    };

    if (supportsDiscount) {
      const discountAmount = majorToMinorUnits(formState.discountRupees);
      if (discountAmount === null) {
        setFormError("Discount amount must be a valid non-negative number.");
        return;
      }
      payload.discountAmount = discountAmount;
    }

    if (!editingId) {
      payload.status = formState.status;
    }

    setFormSubmitting(true);
    try {
      if (editingId) {
        await apiClient.patch(`${endpoint}/${editingId}`, payload);
        setBanner("Draft updated successfully.");
      } else {
        await apiClient.post(endpoint, payload);
        setBanner(`${title.slice(0, -1)} created successfully.`);
      }
      setFormOpen(false);
      await Promise.all([
        fetchDocuments(pagination.page, appliedSearch, statusFilter),
        refreshLedger(),
      ]);
    } catch (err) {
      setFormError(
        err.response?.data?.error?.message ||
          err.message ||
          "Failed to save document."
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleLifecycleTransition = async (doc, suffix, label) => {
    setListError("");
    setBanner("");
    try {
      await apiClient.post(`${endpoint}/${doc._id}/${suffix}`);
      setBanner(`${doc[numberFieldName] || "Document"} ${label}.`);
      await Promise.all([
        fetchDocuments(pagination.page, appliedSearch, statusFilter),
        refreshLedger(),
      ]);
    } catch (err) {
      setListError(
        err.response?.data?.error?.message || err.message || "Action failed."
      );
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancelSubmitting) return;
    setCancelSubmitting(true);
    try {
      await handleLifecycleTransition(cancelTarget, "cancel", "cancelled");
      setCancelTarget(null);
    } finally {
      setCancelSubmitting(false);
    }
  };

  const openDetailModal = async (doc) => {
    setDetailLoading(true);
    setDetailData({ doc });
    try {
      const res = await apiClient.get(`${endpoint}/${doc._id}`);
      setDetailData(res.data);
    } catch (err) {
      setListError(
        err.response?.data?.error?.message || "Failed to load details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDownloadPdf = async (doc) => {
    setListError("");
    try {
      const res = await apiClient.get(`${endpoint}/${doc._id}/pdf`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${doc[numberFieldName] || "invoice"}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setListError(
        err.response?.data?.error?.message || "Failed to download PDF."
      );
    }
  };

  const handleGeneratePaymentLink = async (doc) => {
    setListError("");
    setBanner("");
    try {
      const res = await apiClient.post(`${endpoint}/${doc._id}/payment-link`, {});
      const linkUrl = res.data?.paymentLinkUrl;
      const modeLabel =
        res.data?.mode === "razorpay-live" ? "Razorpay Live/Test" : "Sandbox";
      setBanner(
        `${modeLabel} payment link ready for ${doc[numberFieldName]}: ${linkUrl}`
      );
      await fetchDocuments(pagination.page);
    } catch (err) {
      setListError(
        err.response?.data?.error?.message || "Failed to generate payment link."
      );
    }
  };

  const openPaymentModal = (doc) => {
    setPaymentError("");
    setPaymentTarget(doc);
    setPaymentForm({
      amountRupees: minorToMajorInput(doc.outstandingAmountPaise),
      paymentDate: toDateInputValue(),
      method: "UPI",
      reference: "",
      notes: "",
    });
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (paymentSubmitting || !paymentTarget) return;
    setPaymentError("");

    const amountPaise = majorToMinorUnits(paymentForm.amountRupees);
    if (!amountPaise || amountPaise <= 0) {
      setPaymentError("Payment amount must be greater than 0.");
      return;
    }

    setPaymentSubmitting(true);
    try {
      await apiClient.post(
        `${endpoint}/${paymentTarget._id}/payments`,
        {
          amount: amountPaise,
          paymentDate: paymentForm.paymentDate,
          method: paymentForm.method,
          ...(paymentForm.reference.trim()
            ? { reference: paymentForm.reference.trim() }
            : {}),
          ...(paymentForm.notes.trim()
            ? { notes: paymentForm.notes.trim() }
            : {}),
        },
        {
          headers: {
            "Idempotency-Key": generateIdempotencyKey(mode),
          },
        }
      );
      setPaymentTarget(null);
      setBanner("Payment recorded atomically.");
      await Promise.all([
        fetchDocuments(pagination.page, appliedSearch, statusFilter),
        refreshLedger(),
      ]);
    } catch (err) {
      setPaymentError(
        err.response?.data?.error?.message ||
          err.message ||
          "Failed to record payment."
      );
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const totalGrossPaise =
    mode === "invoice"
      ? summary?.totalInvoicedPaise || 0
      : summary?.totalBilledPaise || 0;
  const totalSettledPaise =
    mode === "invoice"
      ? summary?.totalReceivedPaise || 0
      : summary?.totalPaidPaise || 0;

  return (
    <div className="as-page-container">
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
          <h2 style={{ margin: "0 0 4px 0", color: "var(--as-text)", fontSize: "1.35rem" }}>
            {title}
          </h2>
          <p style={{ margin: 0, color: "var(--as-text-muted)", fontSize: "0.85rem" }}>
            {subtitle}
          </p>
        </div>

        {canWrite && (
          <button type="button" onClick={openCreateModal} style={primaryButtonStyle}>
            + New {mode === "invoice" ? "Invoice" : "Supplier Bill"}
          </button>
        )}
      </div>

      {/* KPI Strip */}
      {summary && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "18px" }}>
          <KpiCard
            label={mode === "invoice" ? "Total Invoiced" : "Total Billed"}
            value={formatMoney(totalGrossPaise, currency)}
            tone="neutral"
          />
          <KpiCard
            label={settledLabel}
            value={formatMoney(totalSettledPaise, currency)}
            tone="positive"
          />
          <KpiCard
            label="Outstanding"
            value={formatMoney(summary.totalOutstandingPaise || 0, currency)}
            tone="accent"
          />
          <KpiCard
            label={`Overdue (${summary.overdueCount || 0})`}
            value={formatMoney(summary.overdueAmountPaise || 0, currency)}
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

      {listError && (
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
          {listError}
        </div>
      )}

      {/* Search & Filter Bar */}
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
          placeholder={`Search by ${numberLabel.toLowerCase()} or notes...`}
          style={{ ...inputStyle, maxWidth: "280px" }}
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ ...inputStyle, width: "auto", minWidth: "160px" }}
        >
          <option value="ALL">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value={activeStatusValue}>{activeStatusValue}</option>
          <option value="PARTIALLY_PAID">Partially Paid</option>
          <option value="PAID">Paid</option>
          <option value="OVERDUE">Overdue</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <button type="submit" style={primaryButtonStyle}>
          Search
        </button>
        {(appliedSearch || statusFilter !== "ALL") && (
          <button
            type="button"
            onClick={() => {
              setSearchInput("");
              setAppliedSearch("");
              setStatusFilter("ALL");
            }}
            style={secondaryButtonStyle}
          >
            Reset
          </button>
        )}
      </form>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : records.length === 0 ? (
        <div
          className="as-card"
          style={{
            padding: "36px",
            textAlign: "center",
            color: "var(--as-text-muted)",
          }}
        >
          No {title.toLowerCase()} found.
        </div>
      ) : (
        <div className="as-table-wrap">
          <table>
            <thead>
              <tr>
                <th>{numberLabel}</th>
                <th>{partyLabel}</th>
                <th>Issue / Due</th>
                <th>Status</th>
                <th className="is-numeric">Total</th>
                <th className="is-numeric">{settledLabel}</th>
                <th className="is-numeric">Outstanding</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((doc) => {
                const partyObj = doc.customer || doc.supplier;
                const canPay =
                  canWrite &&
                  (doc.status === activeStatusValue ||
                    doc.status === "PARTIALLY_PAID") &&
                  doc.outstandingAmountPaise > 0;
                const canActivate = canWrite && doc.status === "DRAFT";
                const canVoid =
                  canCancel &&
                  (doc.status === "DRAFT" || doc.status === activeStatusValue) &&
                  (mode === "invoice"
                    ? doc.amountReceivedPaise === 0
                    : doc.amountPaidPaise === 0);

                return (
                  <tr
                    key={doc._id}
                    onClick={() => openDetailModal(doc)}
                    style={{ cursor: "pointer" }}
                  >
                    <td style={{ fontWeight: 600, color: "var(--as-text)" }}>
                      {doc[numberFieldName] || "Unnumbered"}
                    </td>
                    <td>{partyObj?.name || "—"}</td>
                    <td style={{ fontSize: "0.78rem", color: "var(--as-text-muted)" }}>
                      <span>{formatDate(doc.issueDate)}</span>
                      <br />
                      <span>Due: {formatDate(doc.dueDate)}</span>
                    </td>
                    <td>
                      <StatusBadge status={doc.status} isOverdue={doc.isOverdue} />
                    </td>
                    <td className="is-numeric">
                      {formatMoney(doc.totalAmountPaise, doc.currency)}
                    </td>
                    <td className="is-numeric" style={{ color: "var(--as-positive)" }}>
                      {formatMoney(
                        mode === "invoice"
                          ? doc.amountReceivedPaise
                          : doc.amountPaidPaise,
                        doc.currency
                      )}
                    </td>
                    <td className="is-numeric" style={{ fontWeight: 700 }}>
                      {formatMoney(doc.outstandingAmountPaise, doc.currency)}
                    </td>
                    <td
                      onClick={(e) => e.stopPropagation()}
                      style={{ textAlign: "right", whiteSpace: "nowrap" }}
                    >
                      <div
                        style={{
                          display: "inline-flex",
                          gap: "6px",
                          flexWrap: "wrap",
                          justifyContent: "flex-end",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => openDetailModal(doc)}
                          style={{
                            ...secondaryButtonStyle,
                            padding: "4px 8px",
                            fontSize: "0.75rem",
                          }}
                        >
                          View
                        </button>
                        {mode === "invoice" && (
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(doc)}
                            style={{
                              ...secondaryButtonStyle,
                              padding: "4px 8px",
                              fontSize: "0.75rem",
                              color: "var(--as-accent-text)",
                            }}
                          >
                            PDF
                          </button>
                        )}
                        {mode === "invoice" && canPay && canWrite && (
                          <button
                            type="button"
                            onClick={() => handleGeneratePaymentLink(doc)}
                            style={{
                              ...secondaryButtonStyle,
                              padding: "4px 8px",
                              fontSize: "0.75rem",
                              color: "var(--as-positive)",
                            }}
                          >
                            Pay Link
                          </button>
                        )}
                        {canActivate && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditDraftModal(doc)}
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
                              onClick={() =>
                                handleLifecycleTransition(
                                  doc,
                                  activeStatusEndpointSuffix,
                                  `marked ${activeStatusValue}`
                                )
                              }
                              style={{
                                ...primaryButtonStyle,
                                padding: "4px 8px",
                                fontSize: "0.75rem",
                              }}
                            >
                              {activeStatusActionLabel}
                            </button>
                          </>
                        )}
                        {canPay && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(doc)}
                            style={{
                              ...primaryButtonStyle,
                              background: "#059669",
                              padding: "4px 8px",
                              fontSize: "0.75rem",
                            }}
                          >
                            {paymentButtonLabel}
                          </button>
                        )}
                        {canVoid && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(doc)}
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <PaginationBar
        pagination={pagination}
        onPageChange={(nextPage) =>
          fetchDocuments(nextPage, appliedSearch, statusFilter)
        }
      />

      {/* Create / Edit Draft Modal */}
      {formOpen && (
        <ModalShell
          title={
            editingId
              ? `Edit Draft ${mode === "invoice" ? "Invoice" : "Supplier Bill"}`
              : `Create ${mode === "invoice" ? "Invoice" : "Supplier Bill"}`
          }
          onClose={() => setFormOpen(false)}
          disableClose={formSubmitting}
          maxWidth="740px"
        >
          <form onSubmit={handleSaveDocument}>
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

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                gap: "12px",
                marginBottom: "14px",
              }}
            >
              <div>
                <label style={labelStyle}>{partyLabel} *</label>
                <select
                  value={formState.partyId}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, partyId: e.target.value }))
                  }
                  style={inputStyle}
                >
                  <option value="">Select {partyLabel}</option>
                  {parties.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>
                  {numberLabel} {mode === "invoice" ? "*" : "(Optional)"}
                </label>
                <input
                  type="text"
                  value={formState.docNumber}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, docNumber: e.target.value }))
                  }
                  placeholder={mode === "invoice" ? "INV-2026-001" : "SB-2026-001"}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Issue Date *</label>
                <input
                  type="date"
                  value={formState.issueDate}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, issueDate: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Due Date *</label>
                <input
                  type="date"
                  value={formState.dueDate}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, dueDate: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Line Items */}
            <div style={{ marginBottom: "14px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "6px",
                }}
              >
                <span style={{ ...labelStyle, marginBottom: 0 }}>Line Items *</span>
                <button
                  type="button"
                  onClick={() =>
                    setFormState((s) => ({
                      ...s,
                      lineItems: [...s.lineItems, { ...EMPTY_LINE_ITEM }],
                    }))
                  }
                  style={{ ...secondaryButtonStyle, padding: "4px 10px", fontSize: "0.75rem" }}
                >
                  + Add Line
                </button>
              </div>

              {formState.lineItems.map((li, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "2fr 0.7fr 1fr 0.8fr auto",
                    gap: "8px",
                    marginBottom: "8px",
                    alignItems: "center",
                  }}
                >
                  <input
                    type="text"
                    placeholder="Description"
                    value={li.description}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormState((s) => ({
                        ...s,
                        lineItems: s.lineItems.map((item, i) =>
                          i === idx ? { ...item, description: val } : item
                        ),
                      }));
                    }}
                    style={inputStyle}
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="Qty"
                    value={li.quantity}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormState((s) => ({
                        ...s,
                        lineItems: s.lineItems.map((item, i) =>
                          i === idx ? { ...item, quantity: val } : item
                        ),
                      }));
                    }}
                    style={inputStyle}
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Unit Price (₹)"
                    value={li.unitPriceRupees}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormState((s) => ({
                        ...s,
                        lineItems: s.lineItems.map((item, i) =>
                          i === idx ? { ...item, unitPriceRupees: val } : item
                        ),
                      }));
                    }}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="HSN/SAC"
                    value={li.hsnSac}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormState((s) => ({
                        ...s,
                        lineItems: s.lineItems.map((item, i) =>
                          i === idx ? { ...item, hsnSac: val } : item
                        ),
                      }));
                    }}
                    style={inputStyle}
                  />
                  {formState.lineItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((s) => ({
                          ...s,
                          lineItems: s.lineItems.filter((_, i) => i !== idx),
                        }))
                      }
                      style={{
                        ...secondaryButtonStyle,
                        padding: "6px 8px",
                        color: "#DC2626",
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                gap: "12px",
                marginBottom: "14px",
              }}
            >
              <div>
                <label style={labelStyle}>GST / Tax (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formState.taxRupees}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, taxRupees: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
              {supportsDiscount && (
                <div>
                  <label style={labelStyle}>Discount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formState.discountRupees}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        discountRupees: e.target.value,
                      }))
                    }
                    style={inputStyle}
                  />
                </div>
              )}
              {!editingId && (
                <div>
                  <label style={labelStyle}>Initial Status</label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, status: e.target.value }))
                    }
                    style={inputStyle}
                  >
                    <option value={activeStatusValue}>{activeStatusValue}</option>
                    <option value="DRAFT">DRAFT</option>
                  </select>
                </div>
              )}
            </div>

            <div style={{ marginBottom: "14px" }}>
              <label style={labelStyle}>Notes</label>
              <input
                type="text"
                value={formState.notes}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, notes: e.target.value }))
                }
                style={inputStyle}
              />
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingTop: "12px",
                borderTop: "1px solid #E2E8F0",
              }}
            >
              <div style={{ fontSize: "0.9rem", color: "#0F172A" }}>
                Total:{" "}
                <strong>{formatMoney(liveTotals.totalPaise, currency)}</strong>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  style={secondaryButtonStyle}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  style={primaryButtonStyle}
                >
                  {formSubmitting ? "Saving..." : "Save Document"}
                </button>
              </div>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Detail Modal */}
      {detailData && (
        <ModalShell
          title={`${mode === "invoice" ? "Invoice" : "Supplier Bill"} Details`}
          onClose={() => setDetailData(null)}
          maxWidth="640px"
        >
          {detailLoading ? (
            <p style={{ color: "#64748B" }}>Loading history...</p>
          ) : (
            (() => {
              const doc =
                detailData.invoice || detailData.supplierBill || detailData.doc;
              const history = detailData.receipts || detailData.payments || [];
              return (
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: "12px",
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: "1rem" }}>
                        {doc?.[numberFieldName] || "Unnumbered"}
                      </strong>
                      {doc?.paymentLinkUrl && (
                        <div style={{ marginTop: "4px", fontSize: "0.78rem" }}>
                          Payment Link:{" "}
                          <a
                            href={doc.paymentLinkUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: "#2563EB" }}
                          >
                            {doc.paymentLinkUrl}
                          </a>
                        </div>
                      )}
                      <p style={{ margin: "2px 0", fontSize: "0.82rem", color: "#64748B" }}>
                        {partyLabel}:{" "}
                        {detailData.customer?.name ||
                          detailData.supplier?.name ||
                          doc?.customer?.name ||
                          doc?.supplier?.name ||
                          "—"}
                      </p>
                    </div>
                    <StatusBadge status={doc?.status} isOverdue={doc?.isOverdue} />
                  </div>

                  <div className="order-table" style={{ marginBottom: "14px" }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Qty</th>
                          <th>Unit Price</th>
                          <th>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(doc?.lineItems || []).map((li, idx) => (
                          <tr key={idx}>
                            <td>{li.description}</td>
                            <td>{li.quantity}</td>
                            <td>{formatMoney(li.unitPrice, doc.currency)}</td>
                            <td>{formatMoney(li.amount, doc.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div
                    style={{
                      backgroundColor: "#F8FAFC",
                      padding: "10px 12px",
                      borderRadius: "6px",
                      fontSize: "0.84rem",
                      marginBottom: "14px",
                    }}
                  >
                    <div>
                      Total:{" "}
                      <strong>
                        {formatMoney(
                          detailData.totalAmountPaise ?? doc?.totalAmountPaise,
                          doc?.currency
                        )}
                      </strong>{" "}
                      | {settledLabel}:{" "}
                      <strong style={{ color: "#047857" }}>
                        {formatMoney(
                          detailData.amountReceivedPaise ??
                            detailData.amountPaidPaise ??
                            0,
                          doc?.currency
                        )}
                      </strong>{" "}
                      | Outstanding:{" "}
                      <strong style={{ color: "#1D4ED8" }}>
                        {formatMoney(
                          detailData.outstandingAmountPaise ??
                            doc?.outstandingAmountPaise ??
                            0,
                          doc?.currency
                        )}
                      </strong>
                    </div>
                  </div>

                  <h4 style={{ margin: "0 0 8px 0", fontSize: "0.88rem" }}>
                    Payment History ({history.length})
                  </h4>
                  {history.length === 0 ? (
                    <p style={{ margin: 0, fontSize: "0.82rem", color: "#64748B" }}>
                      No payments recorded yet.
                    </p>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.82rem" }}>
                      {history.map((p) => (
                        <li key={p._id} style={{ marginBottom: "4px" }}>
                          {formatDate(p.paymentDate)} —{" "}
                          <strong>{formatMoney(p.amount, doc?.currency)}</strong>{" "}
                          ({p.method}) {p.reference ? `[Ref: ${p.reference}]` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })()
          )}
        </ModalShell>
      )}

      {/* Payment Recording Modal */}
      {paymentTarget && (
        <ModalShell
          title={`${paymentButtonLabel} — ${
            paymentTarget[numberFieldName] || "Document"
          }`}
          onClose={() => setPaymentTarget(null)}
          disableClose={paymentSubmitting}
          maxWidth="460px"
        >
          <form onSubmit={handleRecordPayment}>
            {paymentError && (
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
                {paymentError}
              </div>
            )}

            <p style={{ margin: "0 0 12px 0", fontSize: "0.84rem", color: "#475569" }}>
              Outstanding balance:{" "}
              <strong>
                {formatMoney(
                  paymentTarget.outstandingAmountPaise,
                  paymentTarget.currency
                )}
              </strong>
            </p>

            <div style={{ marginBottom: "10px" }}>
              <label style={labelStyle}>Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={paymentForm.amountRupees}
                onChange={(e) =>
                  setPaymentForm((f) => ({ ...f, amountRupees: e.target.value }))
                }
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
                <label style={labelStyle}>Payment Date *</label>
                <input
                  type="date"
                  value={paymentForm.paymentDate}
                  onChange={(e) =>
                    setPaymentForm((f) => ({ ...f, paymentDate: e.target.value }))
                  }
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Method</label>
                <select
                  value={paymentForm.method}
                  onChange={(e) =>
                    setPaymentForm((f) => ({ ...f, method: e.target.value }))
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

            <div style={{ marginBottom: "10px" }}>
              <label style={labelStyle}>Reference / UTR</label>
              <input
                type="text"
                value={paymentForm.reference}
                onChange={(e) =>
                  setPaymentForm((f) => ({ ...f, reference: e.target.value }))
                }
                placeholder="UTR / Cheque / Transaction ID"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: "14px" }}>
              <label style={labelStyle}>Notes</label>
              <input
                type="text"
                value={paymentForm.notes}
                onChange={(e) =>
                  setPaymentForm((f) => ({ ...f, notes: e.target.value }))
                }
                style={inputStyle}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                style={secondaryButtonStyle}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paymentSubmitting}
                style={{ ...primaryButtonStyle, background: "#059669" }}
              >
                {paymentSubmitting ? "Recording..." : "Confirm Payment"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title={`Cancel ${mode === "invoice" ? "Invoice" : "Supplier Bill"}?`}
        description={`Voiding "${
          cancelTarget?.[numberFieldName] || "this document"
        }" will exclude it from active ${
          mode === "invoice" ? "receivables" : "payables"
        } and GST totals. This action cannot be undone.`}
        confirmLabel={`Confirm Cancel`}
        cancelLabel="Keep Document"
        loading={cancelSubmitting}
        onCancel={() => {
          if (!cancelSubmitting) setCancelTarget(null);
        }}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
};

export default DocumentLedgerView;
