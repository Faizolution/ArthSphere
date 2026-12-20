import React, { useEffect } from "react";
import { STATUS_STYLES } from "../../utils/currency";

export const inputStyle = {
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--as-border-strong)",
  borderRadius: "6px",
  fontSize: "0.85rem",
  color: "var(--as-text)",
  backgroundColor: "var(--as-surface)",
  boxSizing: "border-box",
};

export const labelStyle = {
  display: "block",
  fontSize: "0.78rem",
  fontWeight: 600,
  color: "var(--as-text-subtle)",
  marginBottom: "4px",
};

export const secondaryButtonStyle = {
  background: "var(--as-surface)",
  border: "1px solid var(--as-border-strong)",
  color: "var(--as-text)",
  padding: "7px 14px",
  borderRadius: "6px",
  fontSize: "0.82rem",
  fontWeight: 500,
  cursor: "pointer",
};

export const primaryButtonStyle = {
  background: "var(--as-accent)",
  border: "none",
  color: "#FFFFFF",
  padding: "8px 16px",
  borderRadius: "6px",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
};

export const dangerButtonStyle = {
  background: "#DC2626",
  border: "none",
  color: "#FFFFFF",
  padding: "8px 16px",
  borderRadius: "6px",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
};

export const StatusBadge = ({ status, isOverdue = false }) => {
  const key = isOverdue ? "OVERDUE" : String(status || "DRAFT").toUpperCase();
  const style = STATUS_STYLES[key] || STATUS_STYLES.DRAFT;
  const label = isOverdue ? `${status} (OVERDUE)` : status;

  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        fontSize: "0.7rem",
        fontWeight: 600,
        borderRadius: "999px",
        backgroundColor: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
};

export const KpiCard = ({
  label,
  value,
  subtext,
  tone = "neutral",
  statusLabel = "",
  trend = "",
  icon = null,
}) => {
  const toneColors = {
    neutral: "var(--as-text)",
    positive: "var(--as-positive)",
    warning: "var(--as-warning)",
    danger: "var(--as-danger)",
    accent: "var(--as-accent-text)",
  };

  const topBarColors = {
    neutral: "var(--as-border-strong)",
    positive: "#10B981",
    warning: "#F59E0B",
    danger: "#EF4444",
    accent: "#4F46E5",
  };

  const pillThemes = {
    neutral: {
      bg: "var(--as-surface-elevated)",
      color: "var(--as-text-subtle)",
      border: "var(--as-border)",
    },
    positive: {
      bg: "var(--as-positive-bg)",
      color: "var(--as-positive)",
      border: "var(--as-positive-border)",
    },
    warning: {
      bg: "var(--as-warning-bg)",
      color: "var(--as-warning)",
      border: "var(--as-warning-border)",
    },
    danger: {
      bg: "var(--as-danger-bg)",
      color: "var(--as-danger)",
      border: "var(--as-danger-border)",
    },
    accent: {
      bg: "var(--as-accent-soft)",
      color: "var(--as-accent-text)",
      border: "var(--as-border)",
    },
  };

  const pillStyle = pillThemes[tone] || pillThemes.neutral;

  return (
    <div
      style={{
        flex: "1 1 200px",
        backgroundColor: "var(--as-surface)",
        border: "1px solid var(--as-border)",
        borderTop: `3px solid ${topBarColors[tone] || topBarColors.neutral}`,
        borderRadius: "10px",
        padding: "14px 16px",
        boxSizing: "border-box",
        boxShadow: "var(--as-shadow-sm)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          marginBottom: "8px",
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: "0.72rem",
            fontWeight: 700,
            color: "var(--as-text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          {icon && <span aria-hidden="true">{icon}</span>}
          <span>{label}</span>
        </p>

        {(statusLabel || trend) && (
          <span
            style={{
              fontSize: "0.68rem",
              fontWeight: 600,
              padding: "2px 7px",
              borderRadius: "999px",
              backgroundColor: pillStyle.bg,
              color: pillStyle.color,
              border: `1px solid ${pillStyle.border}`,
              whiteSpace: "nowrap",
            }}
          >
            {statusLabel || trend}
          </span>
        )}
      </div>

      <p
        className="as-num"
        style={{
          margin: 0,
          fontSize: "1.35rem",
          fontWeight: 700,
          color: toneColors[tone] || toneColors.neutral,
          letterSpacing: "-0.02em",
          lineHeight: 1.25,
        }}
      >
        {value}
      </p>

      {subtext && (
        <p
          style={{
            margin: "6px 0 0 0",
            fontSize: "0.75rem",
            color: "var(--as-text-muted)",
            lineHeight: 1.4,
          }}
        >
          {subtext}
        </p>
      )}
    </div>
  );
};

export const ModalShell = ({
  title,
  onClose,
  maxWidth = "640px",
  disableClose = false,
  children,
}) => {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !disableClose) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, disableClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (!disableClose) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(2, 6, 23, 0.58)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        zIndex: 1300,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth,
          maxHeight: "90vh",
          overflowY: "auto",
          backgroundColor: "var(--as-surface)",
          color: "var(--as-text)",
          borderRadius: "10px",
          border: "1px solid var(--as-border-strong)",
          boxShadow: "var(--as-shadow-lg)",
          padding: "20px 24px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "16px",
            borderBottom: "1px solid var(--as-border)",
            paddingBottom: "10px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "1.05rem", color: "var(--as-text)" }}>
            {title}
          </h3>
          <button
            type="button"
            onClick={() => {
              if (!disableClose) onClose();
            }}
            aria-label="Close modal"
            style={{
              background: "transparent",
              border: "none",
              fontSize: "1.2rem",
              cursor: disableClose ? "not-allowed" : "pointer",
              color: "var(--as-text-muted)",
            }}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const ConfirmModal = ({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <ModalShell
      title={title}
      onClose={onCancel}
      disableClose={loading}
      maxWidth="440px"
    >
      <p
        style={{
          margin: "0 0 18px 0",
          fontSize: "0.88rem",
          color: "var(--as-text-subtle)",
          lineHeight: 1.55,
        }}
      >
        {description}
      </p>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
        <button
          type="button"
          disabled={loading}
          onClick={onCancel}
          style={{
            ...secondaryButtonStyle,
            opacity: loading ? 0.6 : 1,
            cursor: loading ? "not-allowed" : "pointer",
          }}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onConfirm}
          style={{
            ...(tone === "danger" ? dangerButtonStyle : primaryButtonStyle),
            opacity: loading ? 0.7 : 1,
            cursor: loading ? "not-allowed" : "pointer",
          }}
        >
          {loading ? "Processing..." : confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
};

export const PaginationBar = ({ pagination, onPageChange }) => {
  if (!pagination || pagination.totalPages <= 1) return null;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: "14px",
        fontSize: "0.82rem",
        color: "var(--as-text-subtle)",
      }}
    >
      <span>
        Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems}{" "}
        total)
      </span>
      <div style={{ display: "flex", gap: "8px" }}>
        <button
          type="button"
          disabled={!pagination.hasPrevPage}
          onClick={() => onPageChange(pagination.page - 1)}
          style={{
            ...secondaryButtonStyle,
            opacity: pagination.hasPrevPage ? 1 : 0.5,
            cursor: pagination.hasPrevPage ? "pointer" : "not-allowed",
          }}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={!pagination.hasNextPage}
          onClick={() => onPageChange(pagination.page + 1)}
          style={{
            ...secondaryButtonStyle,
            opacity: pagination.hasNextPage ? 1 : 0.5,
            cursor: pagination.hasNextPage ? "pointer" : "not-allowed",
          }}
        >
          Next
        </button>
      </div>
    </div>
  );
};
