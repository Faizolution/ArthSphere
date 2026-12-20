import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import AuthSplitLayout from "./AuthSplitLayout";
import { inputStyle, labelStyle, primaryButtonStyle } from "../shared/UiPrimitives";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function evaluatePasswordStrength(pw) {
  if (!pw) return { score: 0, label: "", color: "var(--as-border)" };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { score: 1, label: "Weak — use 8+ chars with letters & digits", color: "#EF4444" };
  if (score === 2) return { score: 2, label: "Fair — add uppercase or a symbol", color: "#F59E0B" };
  if (score === 3) return { score: 3, label: "Good password", color: "#06B6D4" };
  return { score: 4, label: "Strong password", color: "#10B981" };
}

const Signup = () => {
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const { register } = useAuth();
  const navigate = useNavigate();

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const validate = () => {
    const errors = {};
    if (!name.trim()) {
      errors.name = "Please enter your full name.";
    }
    if (!businessName.trim()) {
      errors.businessName = "Please enter your business enterprise name.";
    }
    if (!email.trim() || !EMAIL_REGEX.test(email.trim())) {
      errors.email = "Please enter a valid business email address.";
    }
    if (!password || password.length < 8) {
      errors.password = "Password must be at least 8 characters long.";
    }
    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage("");

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setErrorMessage(Object.values(errors)[0]);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      await register(name.trim(), email.trim(), password, businessName.trim());
      navigate("/", { replace: true });
    } catch (err) {
      console.error("Signup failure:", err);
      const serverMessage =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        "Registration could not be completed. Please verify your inputs.";
      setErrorMessage(serverMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout subtitle="Provision a multi-tenant financial workspace with GSTIN party validation, UPI QR invoices, and ML cash forecasting in seconds.">
      <div style={{ marginBottom: "20px" }}>
        <h2
          style={{
            fontSize: "1.35rem",
            fontWeight: 700,
            color: "var(--as-text)",
            margin: "0 0 6px 0",
            letterSpacing: "-0.02em",
          }}
        >
          Create your ArthSphere workspace
        </h2>
        <p style={{ fontSize: "0.84rem", color: "var(--as-text-muted)", margin: 0 }}>
          Start free with exact integer-paise AR &amp; AP ledgers.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: "10px 12px",
            marginBottom: "16px",
            backgroundColor: "var(--as-danger-bg)",
            border: "1px solid var(--as-danger-border)",
            color: "var(--as-danger)",
            borderRadius: "8px",
            fontSize: "0.83rem",
            lineHeight: 1.4,
          }}
        >
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div style={{ marginBottom: "14px" }}>
          <label htmlFor="signup-name" style={labelStyle}>
            Full Name
          </label>
          <input
            id="signup-name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (fieldErrors.name) setFieldErrors((f) => ({ ...f, name: "" }));
            }}
            placeholder="e.g. Ramesh Kumar"
            style={{
              ...inputStyle,
              padding: "10px 12px",
              fontSize: "0.92rem",
              borderColor: fieldErrors.name
                ? "var(--as-danger)"
                : "var(--as-border-strong)",
            }}
          />
        </div>

        <div style={{ marginBottom: "14px" }}>
          <label htmlFor="signup-business" style={labelStyle}>
            Business Enterprise Name
          </label>
          <input
            id="signup-business"
            type="text"
            required
            value={businessName}
            onChange={(e) => {
              setBusinessName(e.target.value);
              if (fieldErrors.businessName) {
                setFieldErrors((f) => ({ ...f, businessName: "" }));
              }
            }}
            placeholder="e.g. Kumar Wholesale Traders"
            style={{
              ...inputStyle,
              padding: "10px 12px",
              fontSize: "0.92rem",
              borderColor: fieldErrors.businessName
                ? "var(--as-danger)"
                : "var(--as-border-strong)",
            }}
          />
        </div>

        <div style={{ marginBottom: "14px" }}>
          <label htmlFor="signup-email" style={labelStyle}>
            Work Email Address
          </label>
          <input
            id="signup-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: "" }));
            }}
            placeholder="ramesh@kumarwholesalers.com"
            style={{
              ...inputStyle,
              padding: "10px 12px",
              fontSize: "0.92rem",
              borderColor: fieldErrors.email
                ? "var(--as-danger)"
                : "var(--as-border-strong)",
            }}
          />
        </div>

        <div style={{ marginBottom: "20px" }}>
          <label htmlFor="signup-password" style={labelStyle}>
            Password (Minimum 8 characters)
          </label>
          <div style={{ position: "relative" }}>
            <input
              id="signup-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((f) => ({ ...f, password: "" }));
                }
              }}
              placeholder="••••••••"
              style={{
                ...inputStyle,
                padding: "10px 64px 10px 12px",
                fontSize: "0.92rem",
                borderColor: fieldErrors.password
                  ? "var(--as-danger)"
                  : "var(--as-border-strong)",
              }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              style={{
                position: "absolute",
                right: "8px",
                top: "50%",
                transform: "translateY(-50%)",
                background: "transparent",
                border: "none",
                color: "var(--as-accent-text)",
                fontSize: "0.76rem",
                fontWeight: 600,
                cursor: "pointer",
                padding: "4px 6px",
              }}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          {password && (
            <div style={{ marginTop: "8px" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: "4px",
                  marginBottom: "4px",
                }}
              >
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    style={{
                      height: "4px",
                      borderRadius: "2px",
                      backgroundColor:
                        strength.score >= step
                          ? strength.color
                          : "var(--as-border)",
                    }}
                  />
                ))}
              </div>
              <div style={{ fontSize: "0.73rem", color: strength.color }}>
                {strength.label}
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          style={{
            ...primaryButtonStyle,
            width: "100%",
            padding: "11px 16px",
            fontSize: "0.92rem",
            opacity: submitting ? 0.65 : 1,
            cursor: submitting ? "not-allowed" : "pointer",
          }}
        >
          {submitting ? "Creating Account..." : "Create Business Account"}
        </button>
      </form>

      <div
        style={{
          marginTop: "20px",
          paddingTop: "16px",
          borderTop: "1px solid var(--as-border)",
          textAlign: "center",
          fontSize: "0.84rem",
          color: "var(--as-text-muted)",
        }}
      >
        Already have an account?{" "}
        <Link
          to="/login"
          style={{
            color: "var(--as-accent-text)",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          Sign In
        </Link>
      </div>
    </AuthSplitLayout>
  );
};

export default Signup;
