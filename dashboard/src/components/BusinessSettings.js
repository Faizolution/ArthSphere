import React, { useState, useEffect, useCallback } from "react";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { useLedger } from "../context/LedgerContext";
import {
  formatMoney,
  majorToMinorUnits,
  minorToMajorInput,
} from "../utils/currency";
import {
  inputStyle,
  labelStyle,
  primaryButtonStyle,
  secondaryButtonStyle,
} from "./shared/UiPrimitives";

const CURRENCIES = ["INR", "USD", "EUR", "GBP"];

const BusinessSettings = () => {
  const { business, businessVersion, refreshAuthContext, switchBusiness } = useAuth();
  const { refreshLedger } = useLedger();

  const canManage = Boolean(
    business?.role && ["OWNER", "ADMIN"].includes(business.role)
  );
  const isOwner = business?.role === "OWNER";

  const [bizForm, setBizForm] = useState({
    name: "",
    currency: "INR",
    openingCashRupees: "0.00",
    safetyThresholdRupees: "50000.00",
    gstin: "",
    upiVpa: "",
  });
  const [requiresLegacyConversion, setRequiresLegacyConversion] = useState(false);
  const [savingBiz, setSavingBiz] = useState(false);
  const [bizMessage, setBizMessage] = useState("");
  const [bizError, setBizError] = useState("");

  // New Org Form
  const [newBizName, setNewBizName] = useState("");
  const [newBizCash, setNewBizCash] = useState("0");
  const [creatingBiz, setCreatingBiz] = useState(false);

  // Team Members
  const [members, setMembers] = useState([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("MEMBER");
  const [memberMsg, setMemberMsg] = useState("");
  const [memberError, setMemberError] = useState("");

  const loadSettings = useCallback(async () => {
    if (!business?.id) return;
    try {
      const [bizRes, memRes] = await Promise.all([
        apiClient.get("/api/businesses/current"),
        apiClient.get("/api/businesses/members"),
      ]);
      const b = bizRes.data?.business;
      if (b) {
        setRequiresLegacyConversion(Boolean(b.requiresLegacyConversion));
        setBizForm({
          name: b.name || "",
          currency: b.currency || "INR",
          openingCashRupees: minorToMajorInput(b.openingCashBalance),
          safetyThresholdRupees: minorToMajorInput(b.safetyThreshold),
          gstin: b.gstin || "",
          upiVpa: b.upiVpa || "",
        });
      }
      setMembers(memRes.data?.items || []);
    } catch (err) {
      setBizError(
        err.response?.data?.error?.message || "Failed to load business settings."
      );
    }
  }, [business?.id]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings, businessVersion]);

  const handleSaveBusiness = async (e) => {
    e.preventDefault();
    if (savingBiz || !canManage) return;
    setBizError("");
    setBizMessage("");

    const openingCashBalance = majorToMinorUnits(bizForm.openingCashRupees, {
      allowNegative: true,
    });
    const safetyThreshold = majorToMinorUnits(bizForm.safetyThresholdRupees);

    if (openingCashBalance === null) {
      setBizError("Invalid opening cash balance.");
      return;
    }
    if (safetyThreshold === null) {
      setBizError("Safety threshold must be a non-negative amount.");
      return;
    }

    setSavingBiz(true);
    try {
      await apiClient.patch("/api/businesses/current", {
        name: bizForm.name.trim(),
        currency: bizForm.currency,
        openingCashBalance,
        safetyThreshold,
        gstin: bizForm.gstin.trim().toUpperCase(),
        upiVpa: bizForm.upiVpa.trim().toLowerCase(),
      });
      setBizMessage("Business settings saved.");
      await Promise.all([refreshAuthContext(business.id), refreshLedger()]);
    } catch (err) {
      setBizError(
        err.response?.data?.error?.message || "Failed to update business."
      );
    } finally {
      setSavingBiz(false);
    }
  };

  const handleLegacyConversion = async () => {
    setBizError("");
    setBizMessage("");
    try {
      await apiClient.post("/api/businesses/current/convert-to-paise");
      setBizMessage("Converted legacy monetary values to integer paise.");
      await Promise.all([loadSettings(), refreshLedger()]);
    } catch (err) {
      setBizError(
        err.response?.data?.error?.message || "Conversion failed."
      );
    }
  };

  const handleCreateBusiness = async (e) => {
    e.preventDefault();
    if (creatingBiz || !newBizName.trim()) return;
    setBizError("");
    setBizMessage("");
    const openingCashBalance = majorToMinorUnits(newBizCash, {
      allowNegative: true,
    });
    if (openingCashBalance === null) {
      setBizError("Invalid opening cash amount for new business.");
      return;
    }

    setCreatingBiz(true);
    try {
      const res = await apiClient.post("/api/businesses", {
        name: newBizName.trim(),
        openingCashBalance,
      });
      const createdId = res.data?.business?.id;
      setNewBizName("");
      setNewBizCash("0");
      await refreshAuthContext(createdId);
      if (createdId) switchBusiness(createdId);
      setBizMessage("New business organization created and activated.");
    } catch (err) {
      setBizError(
        err.response?.data?.error?.message || "Failed to create business."
      );
    } finally {
      setCreatingBiz(false);
    }
  };

  const handleInviteMember = async (e) => {
    e.preventDefault();
    setMemberError("");
    setMemberMsg("");
    try {
      await apiClient.post("/api/businesses/members/invite", {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteEmail("");
      setMemberMsg("Team member added.");
      await loadSettings();
    } catch (err) {
      setMemberError(
        err.response?.data?.error?.message || "Failed to add member."
      );
    }
  };

  const handleRoleChange = async (memberId, nextRole) => {
    setMemberError("");
    setMemberMsg("");
    try {
      await apiClient.patch(`/api/businesses/members/${memberId}`, {
        role: nextRole,
      });
      setMemberMsg("Member role updated.");
      await loadSettings();
    } catch (err) {
      setMemberError(
        err.response?.data?.error?.message || "Failed to update role."
      );
    }
  };

  const handleRemoveMember = async (memberId) => {
    setMemberError("");
    setMemberMsg("");
    try {
      await apiClient.delete(`/api/businesses/members/${memberId}`);
      setMemberMsg("Member removed.");
      await loadSettings();
    } catch (err) {
      setMemberError(
        err.response?.data?.error?.message || "Failed to remove member."
      );
    }
  };

  return (
    <div style={{ maxWidth: "980px" }}>
      <h2 style={{ margin: "0 0 4px 0", color: "#0F172A", fontSize: "1.35rem" }}>
        Business Settings & Team Access
      </h2>
      <p style={{ margin: "0 0 18px 0", color: "#64748B", fontSize: "0.85rem" }}>
        Configure opening cash balance, safety threshold alerts, GSTIN, and multi-user RBAC permissions.
      </p>

      {requiresLegacyConversion && isOwner && (
        <div
          style={{
            padding: "12px 16px",
            marginBottom: "16px",
            backgroundColor: "#FEF3C7",
            border: "1px solid #F59E0B",
            borderRadius: "6px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <span style={{ fontSize: "0.85rem", color: "#92400E" }}>
            This business uses legacy major-unit balances. Convert to integer paise to enable live ledger summaries.
          </span>
          <button
            type="button"
            onClick={handleLegacyConversion}
            style={primaryButtonStyle}
          >
            Convert to Paise
          </button>
        </div>
      )}

      {bizMessage && (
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
          {bizMessage}
        </div>
      )}
      {bizError && (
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
          {bizError}
        </div>
      )}

      {/* Active Business Configuration */}
      <form
        onSubmit={handleSaveBusiness}
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "8px",
          padding: "20px",
          marginBottom: "20px",
        }}
      >
        <h3 style={{ margin: "0 0 14px 0", fontSize: "1rem", color: "#0F172A" }}>
          Active Organization Profile
        </h3>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <div>
            <label style={labelStyle}>Business Name</label>
            <input
              type="text"
              disabled={!canManage}
              value={bizForm.name}
              onChange={(e) => setBizForm((f) => ({ ...f, name: e.target.value }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Currency</label>
            <select
              disabled={!canManage}
              value={bizForm.currency}
              onChange={(e) =>
                setBizForm((f) => ({ ...f, currency: e.target.value }))
              }
              style={inputStyle}
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Opening Cash Balance (₹)</label>
            <input
              type="number"
              step="0.01"
              disabled={!canManage}
              value={bizForm.openingCashRupees}
              onChange={(e) =>
                setBizForm((f) => ({ ...f, openingCashRupees: e.target.value }))
              }
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Safety Cash Threshold (₹)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              disabled={!canManage}
              value={bizForm.safetyThresholdRupees}
              onChange={(e) =>
                setBizForm((f) => ({
                  ...f,
                  safetyThresholdRupees: e.target.value,
                }))
              }
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Business GSTIN (Optional)</label>
            <input
              type="text"
              disabled={!canManage}
              maxLength={15}
              value={bizForm.gstin}
              onChange={(e) =>
                setBizForm((f) => ({
                  ...f,
                  gstin: e.target.value.toUpperCase(),
                }))
              }
              placeholder="27AAPFU0939F1ZV"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>UPI ID for Invoice QR (Optional)</label>
            <input
              type="text"
              disabled={!canManage}
              value={bizForm.upiVpa}
              onChange={(e) =>
                setBizForm((f) => ({
                  ...f,
                  upiVpa: e.target.value.trim().toLowerCase(),
                }))
              }
              placeholder="business@okicici"
              style={inputStyle}
            />
          </div>
        </div>
        {canManage && (
          <button type="submit" disabled={savingBiz} style={primaryButtonStyle}>
            {savingBiz ? "Saving..." : "Save Settings"}
          </button>
        )}
      </form>

      {/* Team Members RBAC */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "8px",
          padding: "20px",
          marginBottom: "20px",
        }}
      >
        <h3 style={{ margin: "0 0 12px 0", fontSize: "1rem", color: "#0F172A" }}>
          Team Members ({members.length})
        </h3>
        {memberMsg && (
          <p style={{ color: "#065F46", fontSize: "0.82rem", margin: "0 0 10px 0" }}>
            {memberMsg}
          </p>
        )}
        {memberError && (
          <p style={{ color: "#991B1B", fontSize: "0.82rem", margin: "0 0 10px 0" }}>
            {memberError}
          </p>
        )}

        {canManage && (
          <form
            onSubmit={handleInviteMember}
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              marginBottom: "14px",
              alignItems: "center",
            }}
          >
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Registered user email..."
              style={{ ...inputStyle, maxWidth: "260px" }}
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              style={{ ...inputStyle, width: "auto" }}
            >
              {isOwner && <option value="ADMIN">ADMIN</option>}
              <option value="MEMBER">MEMBER</option>
              <option value="VIEWER">VIEWER</option>
            </select>
            <button type="submit" style={primaryButtonStyle}>
              Add Member
            </button>
          </form>
        )}

        <div className="order-table">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td style={{ fontWeight: 500 }}>{m.name}</td>
                  <td>{m.email}</td>
                  <td>
                    {canManage && m.role !== "OWNER" ? (
                      <select
                        aria-label={`Role for ${m.email}`}
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.id, e.target.value)}
                        style={{ ...inputStyle, width: "auto", padding: "4px 8px" }}
                      >
                        {isOwner && <option value="ADMIN">ADMIN</option>}
                        <option value="MEMBER">MEMBER</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                    ) : (
                      <strong>{m.role}</strong>
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {canManage && m.role !== "OWNER" && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.id)}
                        style={{
                          ...secondaryButtonStyle,
                          color: "#DC2626",
                          borderColor: "#FECACA",
                          padding: "4px 8px",
                          fontSize: "0.75rem",
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create New Business */}
      <form
        onSubmit={handleCreateBusiness}
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "8px",
          padding: "20px",
        }}
      >
        <h3 style={{ margin: "0 0 12px 0", fontSize: "1rem", color: "#0F172A" }}>
          Create Additional Business Organization
        </h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
          <input
            type="text"
            placeholder="New business name"
            value={newBizName}
            onChange={(e) => setNewBizName(e.target.value)}
            style={{ ...inputStyle, maxWidth: "260px" }}
          />
          <input
            type="number"
            step="0.01"
            placeholder="Opening Cash (₹)"
            value={newBizCash}
            onChange={(e) => setNewBizCash(e.target.value)}
            style={{ ...inputStyle, maxWidth: "160px" }}
          />
          <button type="submit" disabled={creatingBiz} style={primaryButtonStyle}>
            {creatingBiz ? "Creating..." : "+ Create Business"}
          </button>
        </div>
        <p style={{ margin: "8px 0 0 0", fontSize: "0.78rem", color: "#64748B" }}>
          Current safety threshold:{" "}
          {formatMoney(business?.safetyThreshold || 0, business?.currency)}
        </p>
      </form>
    </div>
  );
};

export default BusinessSettings;
