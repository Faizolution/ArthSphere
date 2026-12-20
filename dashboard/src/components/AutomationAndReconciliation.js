import React, { useState, useEffect, useCallback } from "react";
import apiClient from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { useLedger } from "../context/LedgerContext";
import {
  formatMoney,
  formatDate,
  toDateInputValue,
  majorToMinorUnits,
} from "../utils/currency";
import {
  inputStyle,
  labelStyle,
  primaryButtonStyle,
  secondaryButtonStyle,
} from "./shared/UiPrimitives";

const FREQUENCIES = ["WEEKLY", "MONTHLY", "QUARTERLY"];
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

const AutomationAndReconciliation = () => {
  const { business, businessVersion } = useAuth();
  const { refreshLedger } = useLedger();
  const currency = business?.currency || "INR";
  const canWrite = Boolean(
    business?.role && ["OWNER", "ADMIN", "MEMBER"].includes(business.role)
  );
  const canAdmin = Boolean(
    business?.role && ["OWNER", "ADMIN"].includes(business.role)
  );

  // Recurring Rules
  const [rules, setRules] = useState([]);
  const [ruleForm, setRuleForm] = useState({
    title: "",
    frequency: "MONTHLY",
    category: "RENT",
    amountRupees: "",
    nextRunDate: toDateInputValue(),
  });
  const [ruleBanner, setRuleBanner] = useState("");
  const [ruleError, setRuleError] = useState("");

  // Reminders
  const [reminderResult, setReminderResult] = useState(null);

  // Bank Reconciliation (CSV + Setu Account Aggregator)
  const [csvText, setCsvText] = useState("");
  const [csvFileName, setCsvFileName] = useState("");
  const [preview, setPreview] = useState(null);
  const [selectedRows, setSelectedRows] = useState({});
  const [reconBanner, setReconBanner] = useState("");
  const [reconError, setReconError] = useState("");

  const [aaProvider, setAaProvider] = useState(null);
  const [aaConsents, setAaConsents] = useState([]);
  const [aaVua, setAaVua] = useState("9876543210@onemoney");
  const [aaBanner, setAaBanner] = useState("");
  const [aaError, setAaError] = useState("");
  const [aaBusy, setAaBusy] = useState(false);

  // Free Public IFSC Verifier
  const [ifscInput, setIfscInput] = useState("SBIN0000691");
  const [ifscResult, setIfscResult] = useState(null);
  const [ifscError, setIfscError] = useState("");
  const [ifscBusy, setIfscBusy] = useState(false);

  const fetchRules = useCallback(async () => {
    try {
      const [rulesRes, aaRes] = await Promise.all([
        apiClient.get("/api/automation/recurring-rules"),
        apiClient.get("/api/open-banking/consents").catch(() => ({ data: {} })),
      ]);
      setRules(rulesRes.data?.items || []);
      if (aaRes?.data) {
        setAaConsents(aaRes.data.items || []);
        setAaProvider(aaRes.data.provider || null);
      }
    } catch (_) {
      setRules([]);
    }
  }, []);

  useEffect(() => {
    fetchRules();
  }, [fetchRules, businessVersion]);

  const handleCreateRule = async (e) => {
    e.preventDefault();
    setRuleError("");
    setRuleBanner("");
    const amount = majorToMinorUnits(ruleForm.amountRupees);
    if (!ruleForm.title.trim() || !amount || amount <= 0) {
      setRuleError("Rule title and positive amount are required.");
      return;
    }

    try {
      await apiClient.post("/api/automation/recurring-rules", {
        ruleType: "OPERATING_EXPENSE",
        title: ruleForm.title.trim(),
        frequency: ruleForm.frequency,
        category: ruleForm.category,
        amount,
        nextRunDate: ruleForm.nextRunDate,
      });
      setRuleForm({
        title: "",
        frequency: "MONTHLY",
        category: "RENT",
        amountRupees: "",
        nextRunDate: toDateInputValue(),
      });
      setRuleBanner("Recurring expense rule saved.");
      await fetchRules();
    } catch (err) {
      setRuleError(
        err.response?.data?.error?.message || "Failed to create recurring rule."
      );
    }
  };

  const handleRunRulesNow = async () => {
    setRuleError("");
    setRuleBanner("");
    try {
      const res = await apiClient.post("/api/automation/recurring-rules/run", {});
      setRuleBanner(
        `Processed ${res.data?.processedCount || 0} due recurring rule(s).`
      );
      await Promise.all([fetchRules(), refreshLedger()]);
    } catch (err) {
      setRuleError(
        err.response?.data?.error?.message || "Failed to run recurring rules."
      );
    }
  };

  const handleDispatchReminders = async () => {
    setRuleError("");
    try {
      const res = await apiClient.post("/api/automation/reminders/dispatch", {});
      setReminderResult(res.data);
    } catch (err) {
      setRuleError(
        err.response?.data?.error?.message || "Failed to dispatch reminders."
      );
    }
  };

  const handleCsvFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCsvText(String(ev.target?.result || ""));
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      "date,description,reference,credit,debit",
      "2026-12-01,Payment received INV-2026-101,UTR998877,15000.00,0",
      "2026-12-03,Supplier bill settlement BILL-2026-012,NEFT4455,0,8500.00",
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "arthsphere-sample-bank-statement.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleLookupIfsc = async (e) => {
    e.preventDefault();
    setIfscError("");
    setIfscResult(null);
    const code = ifscInput.trim().toUpperCase();
    if (!code) {
      setIfscError("Enter an 11-character IFSC code (e.g. SBIN0000691).");
      return;
    }
    setIfscBusy(true);
    try {
      const res = await apiClient.get(`/api/open-banking/ifsc/${code}`);
      setIfscResult(res.data);
    } catch (err) {
      setIfscError(
        err.response?.data?.error?.message || "Failed to verify IFSC code."
      );
    } finally {
      setIfscBusy(false);
    }
  };

  const handleLinkPlaidSandbox = async () => {
    setAaError("");
    setAaBanner("");
    setAaBusy(true);
    try {
      const res = await apiClient.post("/api/open-banking/plaid/link-sandbox", {});
      setAaBanner(
        res.data?.consent?.mode === "plaid-sandbox"
          ? "Connected live Plaid Sandbox bank! Click 'Fetch Bank Feed & Match' below."
          : "Linked local sandbox bank! Add PLAID_CLIENT_ID & PLAID_SECRET to Backend/.env for live Plaid API calls."
      );
      await fetchRules();
    } catch (err) {
      setAaError(
        err.response?.data?.error?.message || "Failed to connect Plaid Sandbox bank."
      );
    } finally {
      setAaBusy(false);
    }
  };

  const handleCreateConsent = async (e) => {
    e.preventDefault();
    setAaError("");
    setAaBanner("");
    setAaBusy(true);
    try {
      const res = await apiClient.post("/api/open-banking/consents", {
        vua: aaVua,
      });
      setAaBanner(
        res.data?.consent?.mode === "setu-live"
          ? "Setu AA consent created. Open the consent URL to approve bank linking."
          : "Sandbox AA consent initiated. Click 'Approve Consent' to activate."
      );
      await fetchRules();
    } catch (err) {
      setAaError(
        err.response?.data?.error?.message || "Failed to initiate AA consent."
      );
    } finally {
      setAaBusy(false);
    }
  };

  const handleSyncConsent = async (consent, simulateApprove = false) => {
    setAaError("");
    setAaBanner("");
    setAaBusy(true);
    try {
      const res = await apiClient.post(
        `/api/open-banking/consents/${consent._id}/sync`,
        { simulateApprove }
      );
      setAaBanner(`Consent status updated: ${res.data?.consent?.status}`);
      await fetchRules();
    } catch (err) {
      setAaError(
        err.response?.data?.error?.message || "Failed to refresh AA consent."
      );
    } finally {
      setAaBusy(false);
    }
  };

  const handleFetchAaFeed = async (consent) => {
    setAaError("");
    setAaBanner("");
    setReconError("");
    setReconBanner("");
    setAaBusy(true);
    try {
      const res = await apiClient.post(
        `/api/open-banking/consents/${consent._id}/fetch-transactions`,
        {}
      );
      const rp = res.data?.reconciliationPreview;
      setPreview(rp || null);
      const initialSel = {};
      for (const p of rp?.proposals || []) {
        if (p.suggestedMatch) initialSel[p.rowIndex] = true;
      }
      setSelectedRows(initialSel);
      setAaBanner(
        `Synced ${res.data?.transactions?.length || 0} bank transaction(s) via ${res.data?.mode}. Review matches below.`
      );
      await fetchRules();
    } catch (err) {
      setAaError(
        err.response?.data?.error?.message || "Failed to fetch AA bank transactions."
      );
    } finally {
      setAaBusy(false);
    }
  };

  const handlePreviewCsv = async (e) => {
    e.preventDefault();
    setReconError("");
    setReconBanner("");
    if (!csvText.trim()) {
      setReconError("Upload a bank CSV file or paste CSV lines first.");
      return;
    }
    try {
      const res = await apiClient.post("/api/reconciliation/preview", {
        csvText,
      });
      setPreview(res.data);
      const initialSel = {};
      for (const p of res.data?.proposals || []) {
        if (p.suggestedMatch) {
          initialSel[p.rowIndex] = true;
        }
      }
      setSelectedRows(initialSel);
    } catch (err) {
      setReconError(
        err.response?.data?.error?.message || "Failed to parse bank CSV."
      );
    }
  };

  const handleCommitMatches = async () => {
    if (!preview) return;
    setReconError("");
    setReconBanner("");

    const matches = (preview.proposals || [])
      .filter((p) => selectedRows[p.rowIndex] && p.suggestedMatch)
      .map((p) => ({
        rowIndex: p.rowIndex,
        entityType: p.suggestedMatch.entityType,
        entityId: p.suggestedMatch.entityId,
        amountPaise: Math.min(p.amountPaise, p.suggestedMatch.outstandingPaise),
        date: p.date,
        reference: p.reference,
      }));

    if (matches.length === 0) {
      setReconError("Select at least one matched row to commit.");
      return;
    }

    try {
      const res = await apiClient.post("/api/reconciliation/commit", {
        batchId: preview.batchId,
        matches,
      });
      setReconBanner(
        `Committed ${res.data.committedCount} match(es) (${res.data.replayedCount} idempotent replay(s)).`
      );
      setPreview(null);
      await refreshLedger();
    } catch (err) {
      setReconError(
        err.response?.data?.error?.message || "Failed to commit reconciliation."
      );
    }
  };

  return (
    <div style={{ maxWidth: "1050px" }}>
      <h2 style={{ margin: "0 0 4px 0", color: "#0F172A", fontSize: "1.35rem" }}>
        Automation &amp; Bank Reconciliation
      </h2>
      <p style={{ margin: "0 0 18px 0", color: "#64748B", fontSize: "0.85rem" }}>
        Automate recurring obligations, trigger overdue payment reminders, and reconcile bank CSV statements idempotently.
      </p>

      {/* Section 1: Recurring Rules & Reminders */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "8px",
          padding: "18px",
          marginBottom: "20px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            marginBottom: "12px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "1rem", color: "#0F172A" }}>
            Recurring Operating Expense Rules ({rules.length})
          </h3>
          {canAdmin && (
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                onClick={handleRunRulesNow}
                style={secondaryButtonStyle}
              >
                Run Due Rules Now
              </button>
              <button
                type="button"
                onClick={handleDispatchReminders}
                style={primaryButtonStyle}
              >
                Dispatch Payment Reminders
              </button>
            </div>
          )}
        </div>

        {ruleBanner && (
          <p style={{ color: "#065F46", fontSize: "0.84rem", margin: "0 0 10px 0" }}>
            {ruleBanner}
          </p>
        )}
        {ruleError && (
          <p style={{ color: "#991B1B", fontSize: "0.84rem", margin: "0 0 10px 0" }}>
            {ruleError}
          </p>
        )}
        {reminderResult && (
          <div
            style={{
              padding: "10px 12px",
              marginBottom: "12px",
              backgroundColor: "#EFF6FF",
              border: "1px solid #BFDBFE",
              borderRadius: "6px",
              fontSize: "0.82rem",
              color: "#1E3A8A",
            }}
          >
            Reminders dispatched: <strong>{reminderResult.remindersSent}</strong> | Cash
            Alert Triggered:{" "}
            <strong>{reminderResult.cashAlertTriggered ? "YES" : "NO"}</strong> (
            {reminderResult.smtpConfigured ? "Live SMTP" : "Dry-run preview"})
          </div>
        )}

        {canWrite && (
          <form
            onSubmit={handleCreateRule}
            style={{
              display: "grid",
              gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr auto",
              gap: "8px",
              marginBottom: "14px",
              alignItems: "end",
            }}
          >
            <div>
              <label style={labelStyle}>Title</label>
              <input
                type="text"
                placeholder="e.g. Monthly Office Rent"
                value={ruleForm.title}
                onChange={(e) =>
                  setRuleForm((f) => ({ ...f, title: e.target.value }))
                }
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Category</label>
              <select
                value={ruleForm.category}
                onChange={(e) =>
                  setRuleForm((f) => ({ ...f, category: e.target.value }))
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
              <label style={labelStyle}>Frequency</label>
              <select
                value={ruleForm.frequency}
                onChange={(e) =>
                  setRuleForm((f) => ({ ...f, frequency: e.target.value }))
                }
                style={inputStyle}
              >
                {FREQUENCIES.map((fr) => (
                  <option key={fr} value={fr}>
                    {fr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                value={ruleForm.amountRupees}
                onChange={(e) =>
                  setRuleForm((f) => ({ ...f, amountRupees: e.target.value }))
                }
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Next Run</label>
              <input
                type="date"
                value={ruleForm.nextRunDate}
                onChange={(e) =>
                  setRuleForm((f) => ({ ...f, nextRunDate: e.target.value }))
                }
                style={inputStyle}
              />
            </div>
            <button type="submit" style={primaryButtonStyle}>
              + Add Rule
            </button>
          </form>
        )}

        {rules.length > 0 && (
          <div className="order-table">
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Frequency</th>
                  <th>Amount</th>
                  <th>Next Run</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r._id}>
                    <td>{r.title}</td>
                    <td>{r.category}</td>
                    <td>{r.frequency}</td>
                    <td>{formatMoney(r.amount || 0, currency)}</td>
                    <td>{formatDate(r.nextRunDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Section 2: Open Banking (Setu Account Aggregator) */}
      <div
        id="open-banking-aa"
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "8px",
          padding: "18px",
          marginBottom: "20px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
            marginBottom: "8px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "1rem", color: "#0F172A" }}>
            Live Bank Sync (Plaid Sandbox / Account Aggregator)
          </h3>
          {aaProvider && (
            <span
              style={{
                fontSize: "0.74rem",
                fontWeight: 600,
                padding: "3px 8px",
                borderRadius: "999px",
                backgroundColor: aaProvider.configured ? "#ECFDF5" : "#FEF3C7",
                color: aaProvider.configured ? "#047857" : "#92400E",
              }}
            >
              {aaProvider.mode === "plaid-sandbox"
                ? "Plaid Sandbox Live Active"
                : aaProvider.configured
                ? "Setu Live API Active"
                : "Local Sandbox Simulator Mode"}
            </span>
          )}
        </div>

        <p style={{ margin: "0 0 12px 0", fontSize: "0.82rem", color: "#64748B" }}>
          Connect a bank feed via <strong>Plaid Sandbox</strong> (instant free keys from{" "}
          <code>dashboard.plaid.com/signup</code>) or AA consent to fetch transactions into reconciliation.
          {aaProvider && !aaProvider.configured && (
            <>
              {" "}
              To enable live Plaid calls, add{" "}
              <code>{aaProvider.missingKeys?.join(", ")}</code> to{" "}
              <code>Backend/.env</code>.
            </>
          )}
        </p>

        {aaBanner && (
          <p style={{ color: "#065F46", fontSize: "0.84rem", margin: "0 0 10px 0" }}>
            {aaBanner}
          </p>
        )}
        {aaError && (
          <p style={{ color: "#991B1B", fontSize: "0.84rem", margin: "0 0 10px 0" }}>
            {aaError}
          </p>
        )}

        {canWrite && (
          <div style={{ marginBottom: "14px" }}>
            <div style={{ marginBottom: "10px" }}>
              <button
                type="button"
                disabled={aaBusy}
                onClick={handleLinkPlaidSandbox}
                style={primaryButtonStyle}
              >
                Connect Plaid Sandbox Bank
              </button>
            </div>
            <form
              onSubmit={handleCreateConsent}
              style={{
                display: "flex",
                gap: "10px",
                flexWrap: "wrap",
                alignItems: "end",
              }}
            >
              <div style={{ flex: "1 1 240px" }}>
                <label style={labelStyle}>Or AA Handle / VUA</label>
                <input
                  type="text"
                  value={aaVua}
                  onChange={(e) => setAaVua(e.target.value)}
                  placeholder="e.g. 9876543210@onemoney"
                  style={inputStyle}
                />
              </div>
              <button type="submit" disabled={aaBusy} style={secondaryButtonStyle}>
                Link AA Consent
              </button>
            </form>
          </div>
        )}

        {aaConsents.length > 0 && (
          <div className="order-table">
            <table>
              <thead>
                <tr>
                  <th>VUA Handle</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Synced Txns</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {aaConsents.map((c) => (
                  <tr key={c._id}>
                    <td>{c.vua}</td>
                    <td>{c.mode}</td>
                    <td>{c.status}</td>
                    <td>{c.syncedTxnCount || 0}</td>
                    <td style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {c.status === "PENDING" && (
                        <>
                          {c.mode === "setu-live" && c.consentUrl && (
                            <a
                              href={c.consentUrl}
                              target="_blank"
                              rel="noreferrer"
                              style={{ ...secondaryButtonStyle, textDecoration: "none" }}
                            >
                              Approve on Setu
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={aaBusy}
                            onClick={() =>
                              handleSyncConsent(c, c.mode !== "setu-live")
                            }
                            style={secondaryButtonStyle}
                          >
                            {c.mode === "setu-live"
                              ? "Refresh Status"
                              : "Approve Sandbox Consent"}
                          </button>
                        </>
                      )}
                      {c.status === "ACTIVE" && (
                        <button
                          type="button"
                          disabled={aaBusy}
                          onClick={() => handleFetchAaFeed(c)}
                          style={primaryButtonStyle}
                        >
                          Fetch Bank Feed &amp; Match
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Section 2B: Public IFSC Bank Branch Verifier */}
      <div
        id="ifsc-verifier"
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "8px",
          padding: "18px",
          marginBottom: "20px",
        }}
      >
        <h3 style={{ margin: "0 0 6px 0", fontSize: "1rem", color: "#0F172A" }}>
          Indian Bank &amp; IFSC Verifier (Public API, Zero Keys Needed)
        </h3>
        <p style={{ margin: "0 0 12px 0", fontSize: "0.82rem", color: "#64748B" }}>
          Verify supplier/customer bank IFSC codes live via <code>ifsc.razorpay.com</code> (cached 24h).
        </p>

        <form
          onSubmit={handleLookupIfsc}
          style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "end" }}
        >
          <div style={{ flex: "1 1 220px" }}>
            <label style={labelStyle}>IFSC Code</label>
            <input
              type="text"
              value={ifscInput}
              onChange={(e) => setIfscInput(e.target.value.toUpperCase())}
              placeholder="e.g. SBIN0000691"
              style={inputStyle}
            />
          </div>
          <button type="submit" disabled={ifscBusy} style={secondaryButtonStyle}>
            {ifscBusy ? "Verifying..." : "Verify IFSC"}
          </button>
        </form>

        {ifscError && (
          <p style={{ color: "#991B1B", fontSize: "0.84rem", margin: "10px 0 0 0" }}>
            {ifscError}
          </p>
        )}
        {ifscResult && (
          <div
            style={{
              marginTop: "12px",
              padding: "10px 12px",
              backgroundColor: "#F8FAFC",
              border: "1px solid #E2E8F0",
              borderRadius: "6px",
              fontSize: "0.84rem",
            }}
          >
            <strong>
              {ifscResult.bank} — {ifscResult.branch}
            </strong>{" "}
            ({ifscResult.city}, {ifscResult.state})
            <div style={{ color: "#475569", fontSize: "0.78rem", marginTop: "4px" }}>
              Rails: {ifscResult.upi ? "UPI " : ""}
              {ifscResult.imps ? "IMPS " : ""}
              {ifscResult.neft ? "NEFT " : ""}
              {ifscResult.rtgs ? "RTGS" : ""} {ifscResult.cached ? "• Cache HIT" : ""}
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Bank Statement CSV Reconciliation */}
      <div
        id="csv-reconciliation"
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "8px",
          padding: "18px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
            marginBottom: "8px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "1rem", color: "#0F172A" }}>
            Bank Statement CSV Auto-Reconciliation
          </h3>
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            style={secondaryButtonStyle}
          >
            Download Sample CSV
          </button>
        </div>
        <p style={{ margin: "0 0 12px 0", fontSize: "0.82rem", color: "#64748B" }}>
          Upload your <code>.csv</code> file below or paste rows directly. Supported headers:{" "}
          <code>date,description,reference,credit,debit</code> or{" "}
          <code>date,description,reference,amount,type</code>.
        </p>

        {reconBanner && (
          <p style={{ color: "#065F46", fontSize: "0.84rem", margin: "0 0 10px 0" }}>
            {reconBanner}
          </p>
        )}
        {reconError && (
          <p style={{ color: "#991B1B", fontSize: "0.84rem", margin: "0 0 10px 0" }}>
            {reconError}
          </p>
        )}

        <form onSubmit={handlePreviewCsv}>
          <div
            style={{
              marginBottom: "10px",
              padding: "12px",
              border: "1px dashed #94A3B8",
              borderRadius: "6px",
              backgroundColor: "#F8FAFC",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Upload bank statement CSV"
              onChange={handleCsvFileUpload}
            />
            {csvFileName && (
              <span style={{ fontSize: "0.8rem", color: "#047857", fontWeight: 600 }}>
                Loaded: {csvFileName}
              </span>
            )}
          </div>
          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={`date,description,reference,credit,debit\n2026-12-01,Payment INV-2026-101,UTR9988,20000.00,0`}
            style={{ ...inputStyle, fontFamily: "monospace", marginBottom: "10px" }}
          />
          <button type="submit" style={primaryButtonStyle}>
            Preview &amp; Score Matches
          </button>
        </form>

        {preview && (
          <div style={{ marginTop: "16px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
              }}
            >
              <span style={{ fontSize: "0.85rem", color: "#334155" }}>
                Batch <code>{preview.batchId}</code>: {preview.matchedCount} of{" "}
                {preview.rowCount} rows matched
              </span>
              {canWrite && preview.matchedCount > 0 && (
                <button
                  type="button"
                  onClick={handleCommitMatches}
                  style={{ ...primaryButtonStyle, background: "#059669" }}
                >
                  Commit Selected Matches
                </button>
              )}
            </div>

            <div className="order-table">
              <table>
                <thead>
                  <tr>
                    <th>Apply</th>
                    <th>Date</th>
                    <th>Description</th>
                    <th>Amount</th>
                    <th>Suggested Match</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.proposals.map((p) => (
                    <tr key={p.rowIndex}>
                      <td>
                        <input
                          type="checkbox"
                          disabled={!p.suggestedMatch}
                          checked={Boolean(selectedRows[p.rowIndex])}
                          onChange={(e) =>
                            setSelectedRows((s) => ({
                              ...s,
                              [p.rowIndex]: e.target.checked,
                            }))
                          }
                        />
                      </td>
                      <td>{formatDate(p.date)}</td>
                      <td>{p.description || p.reference || "—"}</td>
                      <td>
                        {p.direction} {formatMoney(p.amountPaise, currency)}
                      </td>
                      <td>
                        {p.suggestedMatch
                          ? `${p.suggestedMatch.entityType}: ${p.suggestedMatch.label}`
                          : "No match"}
                      </td>
                      <td>
                        {p.suggestedMatch ? `${p.suggestedMatch.score}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AutomationAndReconciliation;
