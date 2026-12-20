import React, { useState, useEffect, useCallback } from "react";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { consumePendingQuickAction } from "../utils/quickActionStore";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const INITIAL_FORM_STATE = {
  name: "",
  contactPerson: "",
  email: "",
  phone: "",
  gstin: "",
  address: "",
  city: "",
  state: "",
  postalCode: "",
  notes: "",
  isActive: true,
};

/**
 * Shared accessible, responsive directory management component for Customers and Suppliers.
 * Calls the real backend API endpoints (/api/customers or /api/suppliers) via apiClient.
 */
const PartyManagementView = ({
  entityType = "customer", // "customer" | "supplier"
  title = "Customers",
  singularLabel = "Customer",
  pluralLabel = "Customers",
  endpoint = "/api/customers",
  subtitle = "Manage business-scoped customer accounts, GSTIN identifiers, and billing contacts.",
}) => {
  const { business } = useAuth();
  const canWrite = Boolean(
    business?.role && ["OWNER", "ADMIN", "MEMBER"].includes(business.role)
  );

  // List & Query State
  const [records, setRecords] = useState([]);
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
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [successBanner, setSuccessBanner] = useState("");

  // Modal & Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState("create"); // "create" | "edit"
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formApiError, setFormApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Row status toggle in-flight tracking
  const [togglingId, setTogglingId] = useState(null);

  // Detail Modal State
  const [viewingRecord, setViewingRecord] = useState(null);

  // Delete Confirmation Modal State
  const [deletingRecord, setDeletingRecord] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const fetchRecords = useCallback(
    async (targetPage = 1, search = appliedSearch, status = statusFilter) => {
      setLoading(true);
      setListError("");
      try {
        const params = {
          page: targetPage,
          limit: 10,
        };
        if (search && search.trim()) {
          params.search = search.trim();
        }
        if (status !== "all") {
          params.isActive = status === "active" ? "true" : "false";
        }

        const response = await apiClient.get(endpoint, { params });
        const data = response.data || {};
        const items =
          data.items ||
          data.customers ||
          data.suppliers ||
          [];
        const safeItems = Array.isArray(items) ? items : [];

        // If the requested page > 1 became empty after a delete or status filter change,
        // automatically fall back to the previous valid page so the user never sees an empty page.
        if (
          safeItems.length === 0 &&
          targetPage > 1 &&
          data.pagination &&
          data.pagination.totalItems > 0
        ) {
          const fallbackPage = Math.min(
            targetPage - 1,
            Math.max(1, data.pagination.totalPages || 1)
          );
          return fetchRecords(fallbackPage, search, status);
        }

        setRecords(safeItems);
        if (data.pagination) {
          setPagination(data.pagination);
        } else {
          setPagination({
            page: targetPage,
            limit: 10,
            totalItems: safeItems.length,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          });
        }
      } catch (err) {
        const msg =
          err.response?.data?.error?.message ||
          err.message ||
          `Failed to load ${pluralLabel.toLowerCase()}.`;
        setListError(msg);
      } finally {
        setLoading(false);
      }
    },
    [endpoint, appliedSearch, statusFilter, pluralLabel]
  );

  useEffect(() => {
    fetchRecords(1, appliedSearch, statusFilter);
  }, [fetchRecords, appliedSearch, statusFilter]);

  // Allow closing active modal via Escape key when not submitting
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (isFormOpen && !submitting) {
        setIsFormOpen(false);
        setFormData(INITIAL_FORM_STATE);
        setEditingId(null);
        setFieldErrors({});
        setFormApiError("");
      } else if (viewingRecord) {
        setViewingRecord(null);
      } else if (deletingRecord && !deleteSubmitting) {
        setDeletingRecord(null);
        setDeleteError("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFormOpen, submitting, viewingRecord, deletingRecord, deleteSubmitting]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const nextSearch = searchInput.trim();
    if (nextSearch === appliedSearch) {
      fetchRecords(1, nextSearch, statusFilter);
    } else {
      setAppliedSearch(nextSearch);
    }
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setAppliedSearch("");
    setStatusFilter("all");
  };

  const validateForm = (values) => {
    const errors = {};
    if (!values.name || !values.name.trim()) {
      errors.name = `${singularLabel} name is required.`;
    } else if (values.name.trim().length > 150) {
      errors.name = `${singularLabel} name cannot exceed 150 characters.`;
    }

    if (values.contactPerson && values.contactPerson.trim().length > 120) {
      errors.contactPerson = "Contact person cannot exceed 120 characters.";
    }

    if (values.email && values.email.trim()) {
      if (!EMAIL_REGEX.test(values.email.trim())) {
        errors.email = "Please enter a valid email address.";
      } else if (values.email.trim().length > 254) {
        errors.email = "Email address cannot exceed 254 characters.";
      }
    }

    if (values.phone && values.phone.trim().length > 30) {
      errors.phone = "Phone number cannot exceed 30 characters.";
    }

    if (values.gstin && values.gstin.trim()) {
      const normalizedGstin = values.gstin.trim().toUpperCase();
      if (!GSTIN_REGEX.test(normalizedGstin)) {
        errors.gstin =
          "Enter a valid 15-character Indian GSTIN (e.g. 27AAPFU0939F1ZV).";
      }
    }

    if (values.address && values.address.trim().length > 500) {
      errors.address = "Address cannot exceed 500 characters.";
    }

    if (values.city && values.city.trim().length > 100) {
      errors.city = "City cannot exceed 100 characters.";
    }

    if (values.state && values.state.trim().length > 100) {
      errors.state = "State cannot exceed 100 characters.";
    }

    if (values.postalCode && values.postalCode.trim().length > 20) {
      errors.postalCode = "Postal code cannot exceed 20 characters.";
    }

    if (values.notes && values.notes.trim().length > 1000) {
      errors.notes = "Notes cannot exceed 1000 characters.";
    }

    return errors;
  };

  const openCreateModal = useCallback(() => {
    setFormMode("create");
    setEditingId(null);
    setFormData(INITIAL_FORM_STATE);
    setFieldErrors({});
    setFormApiError("");
    setSuccessBanner("");
    setIsFormOpen(true);
  }, []);

  useEffect(() => {
    if (!canWrite) return undefined;
    const expected = entityType === "supplier" ? "create-supplier" : "create-customer";
    if (consumePendingQuickAction(expected)) {
      openCreateModal();
    }
    const onQuickAction = (e) => {
      if (e.detail?.action === expected) {
        openCreateModal();
      }
    };
    window.addEventListener("arthsphere:quick-action", onQuickAction);
    return () => window.removeEventListener("arthsphere:quick-action", onQuickAction);
  }, [canWrite, entityType, openCreateModal]);

  const openEditModal = (record) => {
    setFormMode("edit");
    setEditingId(record._id);
    setFormData({
      name: record.name || "",
      contactPerson: record.contactPerson || "",
      email: record.email || "",
      phone: record.phone || "",
      gstin: record.gstin || "",
      address: record.address || "",
      city: record.city || "",
      state: record.state || "",
      postalCode: record.postalCode || "",
      notes: record.notes || "",
      isActive: record.isActive !== false,
    });
    setFieldErrors({});
    setFormApiError("");
    setSuccessBanner("");
    setIsFormOpen(true);
  };

  const closeFormModal = () => {
    if (submitting) return;
    setIsFormOpen(false);
    setFormData(INITIAL_FORM_STATE);
    setEditingId(null);
    setFieldErrors({});
    setFormApiError("");
  };

  const handleFieldChange = (e) => {
    const { name, value, type, checked } = e.target;
    const nextVal = type === "checkbox" ? checked : value;
    setFormData((prev) => ({
      ...prev,
      [name]: nextVal,
    }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormApiError("");
    const validationErrors = validateForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        contactPerson: formData.contactPerson.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        gstin: formData.gstin.trim().toUpperCase(),
        address: formData.address.trim(),
        city: formData.city.trim(),
        state: formData.state.trim(),
        postalCode: formData.postalCode.trim(),
        notes: formData.notes.trim(),
        isActive: Boolean(formData.isActive),
      };

      if (formMode === "create") {
        await apiClient.post(endpoint, payload);
        setSuccessBanner(`${singularLabel} "${payload.name}" created successfully.`);
        setIsFormOpen(false);
        setFormData(INITIAL_FORM_STATE);
        setEditingId(null);
        await fetchRecords(1, appliedSearch, statusFilter);
      } else {
        await apiClient.patch(`${endpoint}/${editingId}`, payload);
        setSuccessBanner(`${singularLabel} "${payload.name}" updated successfully.`);
        setIsFormOpen(false);
        setFormData(INITIAL_FORM_STATE);
        setEditingId(null);
        await fetchRecords(pagination.page, appliedSearch, statusFilter);
      }
    } catch (err) {
      const apiErr = err.response?.data?.error;
      const msg =
        apiErr?.message ||
        err.message ||
        `Unable to save ${singularLabel.toLowerCase()}.`;
      setFormApiError(msg);
      if (apiErr?.field) {
        setFieldErrors((prev) => ({
          ...prev,
          [apiErr.field]: msg,
        }));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActiveStatus = async (record) => {
    if (togglingId) return;
    setTogglingId(record._id);
    setSuccessBanner("");
    setListError("");
    try {
      const nextStatus = !record.isActive;
      await apiClient.patch(`${endpoint}/${record._id}`, {
        isActive: nextStatus,
      });
      setSuccessBanner(
        `${singularLabel} "${record.name}" marked as ${
          nextStatus ? "Active" : "Inactive"
        }.`
      );
      await fetchRecords(pagination.page, appliedSearch, statusFilter);
    } catch (err) {
      const msg =
        err.response?.data?.error?.message ||
        err.message ||
        `Failed to update status for ${record.name}.`;
      setListError(msg);
    } finally {
      setTogglingId(null);
    }
  };

  const openDeleteConfirm = (record) => {
    setDeletingRecord(record);
    setDeleteError("");
    setSuccessBanner("");
  };

  const handleConfirmDelete = async () => {
    if (!deletingRecord || deleteSubmitting) return;
    setDeleteSubmitting(true);
    setDeleteError("");
    try {
      await apiClient.delete(`${endpoint}/${deletingRecord._id}`);
      const deletedName = deletingRecord.name;
      setDeletingRecord(null);
      setSuccessBanner(`${singularLabel} "${deletedName}" deleted successfully.`);
      await fetchRecords(pagination.page, appliedSearch, statusFilter);
    } catch (err) {
      const msg =
        err.response?.data?.error?.message ||
        err.message ||
        `Could not delete ${singularLabel.toLowerCase()}.`;
      setDeleteError(msg);
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleDeactivateFromDeleteModal = async () => {
    if (!deletingRecord || deleteSubmitting) return;
    setDeleteSubmitting(true);
    setDeleteError("");
    try {
      await apiClient.patch(`${endpoint}/${deletingRecord._id}`, {
        isActive: false,
      });
      const targetName = deletingRecord.name;
      setDeletingRecord(null);
      setSuccessBanner(
        `${singularLabel} "${targetName}" has been deactivated (archived) safely.`
      );
      await fetchRecords(pagination.page, appliedSearch, statusFilter);
    } catch (err) {
      const msg =
        err.response?.data?.error?.message ||
        err.message ||
        `Failed to deactivate ${singularLabel.toLowerCase()}.`;
      setDeleteError(msg);
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const inputBaseStyle = {
    width: "100%",
    padding: "8px 10px",
    fontSize: "0.875rem",
    borderRadius: "4px",
    border: "1px solid #CBD5E1",
    boxSizing: "border-box",
    color: "#0F172A",
  };

  return (
    <div style={{ paddingBottom: "32px" }}>
      {/* Page Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          marginBottom: "18px",
        }}
      >
        <div>
          <h3 className="title" style={{ margin: 0, fontWeight: 500, color: "#0F172A" }}>
            {title} ({pagination.totalItems})
          </h3>
          <p style={{ margin: "4px 0 0 0", fontSize: "0.82rem", color: "#64748B" }}>
            {subtitle}
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            className="btn btn-blue"
            onClick={openCreateModal}
            style={{
              border: "none",
              cursor: "pointer",
              fontSize: "0.85rem",
              fontWeight: 600,
              borderRadius: "4px",
              padding: "9px 16px",
            }}
          >
            + Add {singularLabel}
          </button>
        )}
      </div>

      {/* Success Banner */}
      {successBanner && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            marginBottom: "16px",
            backgroundColor: "#ECFDF5",
            border: "1px solid #A7F3D0",
            borderRadius: "6px",
            color: "#065F46",
            fontSize: "0.85rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{successBanner}</span>
          <button
            type="button"
            onClick={() => setSuccessBanner("")}
            aria-label="Dismiss message"
            style={{
              background: "transparent",
              border: "none",
              color: "#065F46",
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Search & Status Filter Bar */}
      <form
        onSubmit={handleSearchSubmit}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "10px",
          alignItems: "center",
          marginBottom: "16px",
          backgroundColor: "#F8FAFC",
          padding: "12px",
          borderRadius: "6px",
          border: "1px solid #E2E8F0",
        }}
      >
        <div style={{ flex: "1 1 240px" }}>
          <input
            id={`${entityType}-search-input`}
            type="search"
            aria-label={`Search ${pluralLabel}`}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={`Search ${pluralLabel.toLowerCase()} by name, phone, email, GSTIN, or city...`}
            style={inputBaseStyle}
          />
        </div>

        <div>
          <select
            id={`${entityType}-status-filter`}
            aria-label="Status Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ ...inputBaseStyle, width: "auto", minWidth: "130px" }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        <button
          type="submit"
          className="btn btn-blue"
          style={{
            border: "none",
            cursor: "pointer",
            padding: "8px 14px",
            borderRadius: "4px",
            fontSize: "0.82rem",
          }}
        >
          Search
        </button>

        {(appliedSearch || statusFilter !== "all") && (
          <button
            type="button"
            onClick={handleClearSearch}
            style={{
              background: "#FFFFFF",
              border: "1px solid #CBD5E1",
              color: "#475569",
              cursor: "pointer",
              padding: "8px 12px",
              borderRadius: "4px",
              fontSize: "0.82rem",
            }}
          >
            Reset
          </button>
        )}
      </form>

      {/* API Error Banner */}
      {listError && (
        <div
          role="alert"
          style={{
            padding: "12px 14px",
            marginBottom: "16px",
            backgroundColor: "#FEF2F2",
            border: "1px solid #FECACA",
            borderRadius: "6px",
            color: "#991B1B",
            fontSize: "0.85rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{listError}</span>
          <button
            type="button"
            onClick={() => fetchRecords(pagination.page, appliedSearch, statusFilter)}
            style={{
              background: "#FFFFFF",
              border: "1px solid #FCA5A5",
              color: "#991B1B",
              padding: "4px 10px",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "0.78rem",
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Table / Loading / Empty State */}
      {loading ? (
        <div
          style={{
            padding: "40px 20px",
            textAlign: "center",
            color: "#64748B",
            fontSize: "0.9rem",
            border: "1px solid #E2E8F0",
            borderRadius: "6px",
          }}
        >
          Loading {pluralLabel.toLowerCase()}...
        </div>
      ) : records.length === 0 && !listError ? (
        <div
          style={{
            padding: "40px 20px",
            textAlign: "center",
            backgroundColor: "#FFFFFF",
            border: "1px solid #E2E8F0",
            borderRadius: "6px",
          }}
        >
          <p style={{ margin: "0 0 8px 0", fontSize: "0.95rem", color: "#334155", fontWeight: 500 }}>
            No {pluralLabel.toLowerCase()} found.
          </p>
          <p style={{ margin: "0 0 16px 0", fontSize: "0.82rem", color: "#64748B" }}>
            {appliedSearch || statusFilter !== "all"
              ? "Try adjusting your search query or status filter."
              : `Get started by adding your first ${singularLabel.toLowerCase()} record.`}
          </p>
          {canWrite && !appliedSearch && statusFilter === "all" && (
            <button
              type="button"
              className="btn btn-blue"
              onClick={openCreateModal}
              style={{
                border: "none",
                cursor: "pointer",
                padding: "8px 16px",
                borderRadius: "4px",
                fontSize: "0.82rem",
              }}
            >
              + Add {singularLabel}
            </button>
          )}
        </div>
      ) : records.length > 0 ? (
        <div className="order-table" style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>{singularLabel} Name</th>
                <th style={{ textAlign: "left" }}>Contact Person</th>
                <th style={{ textAlign: "left" }}>Phone / Email</th>
                <th style={{ textAlign: "left" }}>GSTIN</th>
                <th style={{ textAlign: "left" }}>Location</th>
                <th style={{ textAlign: "center" }}>Status</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec._id}>
                  <td style={{ textAlign: "left", fontWeight: 500, color: "#0F172A" }}>
                    {rec.name}
                  </td>
                  <td style={{ textAlign: "left", color: "#475569" }}>
                    {rec.contactPerson || "—"}
                  </td>
                  <td style={{ textAlign: "left", fontSize: "0.82rem", color: "#334155" }}>
                    <div>{rec.phone || "—"}</div>
                    {rec.email && (
                      <div style={{ color: "#64748B", fontSize: "0.76rem" }}>
                        {rec.email}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: "left", fontFamily: "monospace", fontSize: "0.8rem" }}>
                    {rec.gstin || "—"}
                  </td>
                  <td style={{ textAlign: "left", fontSize: "0.82rem", color: "#475569" }}>
                    {[rec.city, rec.state].filter(Boolean).join(", ") || "—"}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: "12px",
                        fontSize: "0.72rem",
                        fontWeight: 600,
                        backgroundColor: rec.isActive !== false ? "#DCFCE7" : "#F1F5F9",
                        color: rec.isActive !== false ? "#166534" : "#64748B",
                      }}
                    >
                      {rec.isActive !== false ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td style={{ textAlign: "right", fontSize: "0.8rem", whiteSpace: "nowrap" }}>
                    <button
                      type="button"
                      onClick={() => setViewingRecord(rec)}
                      style={{
                        background: "transparent",
                        border: "1px solid #CBD5E1",
                        color: "#334155",
                        padding: "4px 8px",
                        borderRadius: "4px",
                        cursor: "pointer",
                        marginRight: "6px",
                        fontSize: "0.75rem",
                      }}
                    >
                      View
                    </button>
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          style={{
                            background: "#EFF6FF",
                            border: "1px solid #BFDBFE",
                            color: "#1D4ED8",
                            padding: "4px 8px",
                            borderRadius: "4px",
                            cursor: "pointer",
                            marginRight: "6px",
                            fontSize: "0.75rem",
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === rec._id}
                          onClick={() => handleToggleActiveStatus(rec)}
                          style={{
                            background: "#F8FAFC",
                            border: "1px solid #CBD5E1",
                            color: "#475569",
                            padding: "4px 8px",
                            borderRadius: "4px",
                            cursor: togglingId === rec._id ? "wait" : "pointer",
                            marginRight: "6px",
                            fontSize: "0.75rem",
                          }}
                        >
                          {rec.isActive !== false ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteConfirm(rec)}
                          style={{
                            background: "#FEF2F2",
                            border: "1px solid #FECACA",
                            color: "#DC2626",
                            padding: "4px 8px",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "0.75rem",
                          }}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Pagination Controls */}
      {!loading && pagination.totalItems > 0 && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: "14px",
            fontSize: "0.82rem",
            color: "#64748B",
          }}
        >
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} total)
          </span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              disabled={!pagination.hasPrevPage}
              onClick={() =>
                fetchRecords(pagination.page - 1, appliedSearch, statusFilter)
              }
              style={{
                padding: "6px 12px",
                borderRadius: "4px",
                border: "1px solid #CBD5E1",
                background: pagination.hasPrevPage ? "#FFFFFF" : "#F8FAFC",
                color: pagination.hasPrevPage ? "#0F172A" : "#94A3B8",
                cursor: pagination.hasPrevPage ? "pointer" : "not-allowed",
                fontSize: "0.8rem",
              }}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() =>
                fetchRecords(pagination.page + 1, appliedSearch, statusFilter)
              }
              style={{
                padding: "6px 12px",
                borderRadius: "4px",
                border: "1px solid #CBD5E1",
                background: pagination.hasNextPage ? "#FFFFFF" : "#F8FAFC",
                color: pagination.hasNextPage ? "#0F172A" : "#94A3B8",
                cursor: pagination.hasNextPage ? "pointer" : "not-allowed",
                fontSize: "0.8rem",
              }}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${entityType}-form-title`}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1200,
            padding: "16px",
          }}
        >
          <div
            style={{
              backgroundColor: "#FFFFFF",
              borderRadius: "8px",
              width: "100%",
              maxWidth: "560px",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "22px 24px",
              boxShadow: "0 10px 25px rgba(0, 0, 0, 0.15)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "16px",
                borderBottom: "1px solid #E2E8F0",
                paddingBottom: "10px",
              }}
            >
              <h4
                id={`${entityType}-form-title`}
                style={{ margin: 0, fontSize: "1.05rem", color: "#0F172A" }}
              >
                {formMode === "create"
                  ? `Add New ${singularLabel}`
                  : `Edit ${singularLabel}`}
              </h4>
              <button
                type="button"
                onClick={closeFormModal}
                aria-label="Close form"
                style={{
                  background: "transparent",
                  border: "none",
                  fontSize: "1.2rem",
                  cursor: "pointer",
                  color: "#64748B",
                }}
              >
                ×
              </button>
            </div>

            {formApiError && (
              <div
                role="alert"
                style={{
                  padding: "10px 12px",
                  marginBottom: "14px",
                  backgroundColor: "#FEF2F2",
                  border: "1px solid #FECACA",
                  borderRadius: "4px",
                  color: "#991B1B",
                  fontSize: "0.82rem",
                }}
              >
                {formApiError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} noValidate>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                {/* Name */}
                <div style={{ gridColumn: "1 / -1" }}>
                  <label
                    htmlFor={`${entityType}-name`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    {singularLabel} Name *
                  </label>
                  <input
                    id={`${entityType}-name`}
                    name="name"
                    type="text"
                    required
                    value={formData.name}
                    onChange={handleFieldChange}
                    aria-invalid={Boolean(fieldErrors.name)}
                    style={{
                      ...inputBaseStyle,
                      borderColor: fieldErrors.name ? "#DC2626" : "#CBD5E1",
                    }}
                  />
                  {fieldErrors.name && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.name}
                    </span>
                  )}
                </div>

                {/* Contact Person */}
                <div>
                  <label
                    htmlFor={`${entityType}-contactPerson`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    Contact Person
                  </label>
                  <input
                    id={`${entityType}-contactPerson`}
                    name="contactPerson"
                    type="text"
                    value={formData.contactPerson}
                    onChange={handleFieldChange}
                    style={inputBaseStyle}
                  />
                  {fieldErrors.contactPerson && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.contactPerson}
                    </span>
                  )}
                </div>

                {/* GSTIN */}
                <div>
                  <label
                    htmlFor={`${entityType}-gstin`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    GSTIN (Optional)
                  </label>
                  <input
                    id={`${entityType}-gstin`}
                    name="gstin"
                    type="text"
                    placeholder="27AAPFU0939F1ZV"
                    value={formData.gstin}
                    onChange={handleFieldChange}
                    aria-invalid={Boolean(fieldErrors.gstin)}
                    style={{
                      ...inputBaseStyle,
                      textTransform: "uppercase",
                      borderColor: fieldErrors.gstin ? "#DC2626" : "#CBD5E1",
                    }}
                  />
                  {fieldErrors.gstin && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.gstin}
                    </span>
                  )}
                </div>

                {/* Email */}
                <div>
                  <label
                    htmlFor={`${entityType}-email`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    Email Address
                  </label>
                  <input
                    id={`${entityType}-email`}
                    name="email"
                    type="email"
                    value={formData.email}
                    onChange={handleFieldChange}
                    aria-invalid={Boolean(fieldErrors.email)}
                    style={{
                      ...inputBaseStyle,
                      borderColor: fieldErrors.email ? "#DC2626" : "#CBD5E1",
                    }}
                  />
                  {fieldErrors.email && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.email}
                    </span>
                  )}
                </div>

                {/* Phone */}
                <div>
                  <label
                    htmlFor={`${entityType}-phone`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    Phone Number
                  </label>
                  <input
                    id={`${entityType}-phone`}
                    name="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={handleFieldChange}
                    style={inputBaseStyle}
                  />
                  {fieldErrors.phone && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.phone}
                    </span>
                  )}
                </div>

                {/* Billing Address */}
                <div style={{ gridColumn: "1 / -1" }}>
                  <label
                    htmlFor={`${entityType}-address`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    Billing Address
                  </label>
                  <input
                    id={`${entityType}-address`}
                    name="address"
                    type="text"
                    value={formData.address}
                    onChange={handleFieldChange}
                    style={inputBaseStyle}
                  />
                  {fieldErrors.address && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.address}
                    </span>
                  )}
                </div>

                {/* City */}
                <div>
                  <label
                    htmlFor={`${entityType}-city`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    City
                  </label>
                  <input
                    id={`${entityType}-city`}
                    name="city"
                    type="text"
                    value={formData.city}
                    onChange={handleFieldChange}
                    style={inputBaseStyle}
                  />
                  {fieldErrors.city && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.city}
                    </span>
                  )}
                </div>

                {/* State & PIN */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                  <div>
                    <label
                      htmlFor={`${entityType}-state`}
                      style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                    >
                      State
                    </label>
                    <input
                      id={`${entityType}-state`}
                      name="state"
                      type="text"
                      value={formData.state}
                      onChange={handleFieldChange}
                      style={inputBaseStyle}
                    />
                    {fieldErrors.state && (
                      <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                        {fieldErrors.state}
                      </span>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor={`${entityType}-postalCode`}
                      style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                    >
                      PIN Code
                    </label>
                    <input
                      id={`${entityType}-postalCode`}
                      name="postalCode"
                      type="text"
                      value={formData.postalCode}
                      onChange={handleFieldChange}
                      style={inputBaseStyle}
                    />
                    {fieldErrors.postalCode && (
                      <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                        {fieldErrors.postalCode}
                      </span>
                    )}
                  </div>
                </div>

                {/* Notes */}
                <div style={{ gridColumn: "1 / -1" }}>
                  <label
                    htmlFor={`${entityType}-notes`}
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px", color: "#334155" }}
                  >
                    Notes
                  </label>
                  <textarea
                    id={`${entityType}-notes`}
                    name="notes"
                    rows={2}
                    value={formData.notes}
                    onChange={handleFieldChange}
                    style={inputBaseStyle}
                  />
                  {fieldErrors.notes && (
                    <span role="alert" style={{ color: "#DC2626", fontSize: "0.75rem" }}>
                      {fieldErrors.notes}
                    </span>
                  )}
                </div>

                {/* Active Checkbox */}
                <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "8px" }}>
                  <input
                    id={`${entityType}-isActive`}
                    name="isActive"
                    type="checkbox"
                    checked={Boolean(formData.isActive)}
                    onChange={handleFieldChange}
                  />
                  <label
                    htmlFor={`${entityType}-isActive`}
                    style={{ fontSize: "0.82rem", color: "#334155" }}
                  >
                    Active account (available for new invoices/bills)
                  </label>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "18px",
                  borderTop: "1px solid #E2E8F0",
                  paddingTop: "14px",
                }}
              >
                <button
                  type="button"
                  onClick={closeFormModal}
                  disabled={submitting}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "4px",
                    border: "1px solid #CBD5E1",
                    background: "#FFFFFF",
                    color: "#475569",
                    cursor: "pointer",
                    fontSize: "0.84rem",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-blue"
                  style={{
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "4px",
                    cursor: submitting ? "wait" : "pointer",
                    fontSize: "0.84rem",
                    fontWeight: 600,
                  }}
                >
                  {submitting
                    ? "Saving..."
                    : formMode === "create"
                    ? `Create ${singularLabel}`
                    : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Details Modal */}
      {viewingRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${entityType}-detail-title`}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1200,
            padding: "16px",
          }}
        >
          <div
            style={{
              backgroundColor: "#FFFFFF",
              borderRadius: "8px",
              width: "100%",
              maxWidth: "480px",
              padding: "22px 24px",
              boxShadow: "0 10px 25px rgba(0, 0, 0, 0.15)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid #E2E8F0",
                paddingBottom: "10px",
                marginBottom: "14px",
              }}
            >
              <h4
                id={`${entityType}-detail-title`}
                style={{ margin: 0, fontSize: "1.05rem", color: "#0F172A" }}
              >
                {viewingRecord.name}
              </h4>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                aria-label="Close details"
                style={{
                  background: "transparent",
                  border: "none",
                  fontSize: "1.2rem",
                  cursor: "pointer",
                  color: "#64748B",
                }}
              >
                ×
              </button>
            </div>

            <div style={{ fontSize: "0.85rem", color: "#334155", lineHeight: 1.6 }}>
              <p style={{ margin: "4px 0" }}>
                <strong>Status:</strong>{" "}
                {viewingRecord.isActive !== false ? "Active" : "Inactive"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Contact Person:</strong>{" "}
                {viewingRecord.contactPerson || "Not specified"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>GSTIN:</strong> {viewingRecord.gstin || "Not registered"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Email:</strong> {viewingRecord.email || "Not provided"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Phone:</strong> {viewingRecord.phone || "Not provided"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Address:</strong>{" "}
                {[
                  viewingRecord.address,
                  viewingRecord.city,
                  viewingRecord.state,
                  viewingRecord.postalCode,
                ]
                  .filter(Boolean)
                  .join(", ") || "Not provided"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Notes:</strong> {viewingRecord.notes || "None"}
              </p>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "16px" }}>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                style={{
                  padding: "7px 14px",
                  borderRadius: "4px",
                  border: "1px solid #CBD5E1",
                  background: "#FFFFFF",
                  color: "#334155",
                  cursor: "pointer",
                  fontSize: "0.82rem",
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${entityType}-delete-title`}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1200,
            padding: "16px",
          }}
        >
          <div
            style={{
              backgroundColor: "#FFFFFF",
              borderRadius: "8px",
              width: "100%",
              maxWidth: "440px",
              padding: "22px 24px",
              boxShadow: "0 10px 25px rgba(0, 0, 0, 0.15)",
            }}
          >
            <h4
              id={`${entityType}-delete-title`}
              style={{ margin: "0 0 10px 0", fontSize: "1rem", color: "#0F172A" }}
            >
              Delete {singularLabel} "{deletingRecord.name}"?
            </h4>
            <p style={{ margin: "0 0 14px 0", fontSize: "0.84rem", color: "#475569" }}>
              Permanent deletion is only allowed if this {singularLabel.toLowerCase()} has no linked
              invoices or bills. To preserve historical records, you can deactivate them instead.
            </p>

            {deleteError && (
              <div
                role="alert"
                style={{
                  padding: "10px 12px",
                  marginBottom: "14px",
                  backgroundColor: "#FEF2F2",
                  border: "1px solid #FECACA",
                  borderRadius: "4px",
                  color: "#991B1B",
                  fontSize: "0.82rem",
                }}
              >
                {deleteError}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={() => setDeletingRecord(null)}
                style={{
                  padding: "7px 12px",
                  borderRadius: "4px",
                  border: "1px solid #CBD5E1",
                  background: "#FFFFFF",
                  color: "#475569",
                  cursor: "pointer",
                  fontSize: "0.82rem",
                }}
              >
                Cancel
              </button>
              {deletingRecord.isActive !== false && (
                <button
                  type="button"
                  disabled={deleteSubmitting}
                  onClick={handleDeactivateFromDeleteModal}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "4px",
                    border: "1px solid #BFDBFE",
                    background: "#EFF6FF",
                    color: "#1D4ED8",
                    cursor: "pointer",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                  }}
                >
                  Deactivate Instead
                </button>
              )}
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={handleConfirmDelete}
                style={{
                  padding: "7px 14px",
                  borderRadius: "4px",
                  border: "1px solid #DC2626",
                  background: "#DC2626",
                  color: "#FFFFFF",
                  cursor: "pointer",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                }}
              >
                {deleteSubmitting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PartyManagementView;
