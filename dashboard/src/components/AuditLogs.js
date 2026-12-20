import React, { useState, useEffect, useCallback } from "react";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { PaginationBar, inputStyle } from "./shared/UiPrimitives";

const ENTITY_TYPES = [
  "ALL",
  "Invoice",
  "PaymentReceipt",
  "SupplierBill",
  "SupplierBillPayment",
  "OperatingExpense",
  "Customer",
  "Supplier",
  "Business",
  "BusinessMembership",
  "User",
];

const AuditLogs = () => {
  const { business, businessVersion } = useAuth();
  const canView = Boolean(
    business?.role && ["OWNER", "ADMIN"].includes(business.role)
  );

  const [items, setItems] = useState([]);
  const [entityType, setEntityType] = useState("ALL");
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    totalItems: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchLogs = useCallback(
    async (page = 1, entity = entityType) => {
      if (!canView) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const params = { page, limit: 20 };
        if (entity !== "ALL") params.entityType = entity;
        const res = await apiClient.get("/api/audit-logs", { params });
        setItems(res.data?.items || []);
        if (res.data?.pagination) setPagination(res.data.pagination);
      } catch (err) {
        setError(
          err.response?.data?.error?.message || "Failed to load audit logs."
        );
      } finally {
        setLoading(false);
      }
    },
    [canView, entityType]
  );

  useEffect(() => {
    fetchLogs(1, entityType);
  }, [fetchLogs, entityType, businessVersion]);

  if (!canView) {
    return (
      <div
        style={{
          padding: "24px",
          backgroundColor: "#FEF2F2",
          border: "1px solid #FECACA",
          borderRadius: "6px",
          color: "#991B1B",
        }}
      >
        Audit logs are restricted to OWNER and ADMIN roles.
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "1100px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          marginBottom: "16px",
        }}
      >
        <div>
          <h2 style={{ margin: "0 0 4px 0", color: "#0F172A", fontSize: "1.35rem" }}>
            Financial & Security Audit Log
          </h2>
          <p style={{ margin: 0, color: "#64748B", fontSize: "0.85rem" }}>
            Immutable chronological record of auth, RBAC, and ledger mutations.
          </p>
        </div>

        <select
          aria-label="Filter entity type"
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          style={{ ...inputStyle, width: "auto" }}
        >
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t === "ALL" ? "All Entities" : t}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" style={{ color: "#991B1B", marginBottom: "12px" }}>
          {error}
        </div>
      )}

      {loading ? (
        <p style={{ color: "#64748B" }}>Loading audit trail...</p>
      ) : items.length === 0 ? (
        <p style={{ color: "#64748B" }}>No audit events recorded yet.</p>
      ) : (
        <div className="order-table" style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Actor</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {items.map((log) => (
                <tr key={log._id}>
                  <td style={{ fontSize: "0.76rem", whiteSpace: "nowrap" }}>
                    {new Date(log.createdAt).toLocaleString("en-IN")}
                  </td>
                  <td>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        fontWeight: 600,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        backgroundColor: "#EFF6FF",
                        color: "#1D4ED8",
                      }}
                    >
                      {log.action}
                    </span>
                  </td>
                  <td style={{ fontSize: "0.8rem" }}>{log.entityType}</td>
                  <td style={{ fontSize: "0.8rem" }}>{log.actorEmail || "System"}</td>
                  <td
                    style={{
                      fontSize: "0.74rem",
                      color: "#475569",
                      maxWidth: "320px",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {log.metadata ? JSON.stringify(log.metadata) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PaginationBar
        pagination={pagination}
        onPageChange={(nextPage) => fetchLogs(nextPage, entityType)}
      />
    </div>
  );
};

export default AuditLogs;
