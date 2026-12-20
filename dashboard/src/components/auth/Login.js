import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import AuthSplitLayout from "./AuthSplitLayout";
import { inputStyle, labelStyle, primaryButtonStyle } from "../shared/UiPrimitives";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname || "/";

  const validate = () => {
    const errors = {};
    if (!email.trim()) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (!password) {
      errors.password = "Password is required.";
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
      setErrorMessage("Please fix the highlighted fields below.");
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      console.error("Login failure:", err);
      const serverMessage =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        "Invalid credentials or server unreachable. Please try again.";
      setErrorMessage(serverMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout subtitle="Access real-time cash balances, GST invoicing, bank reconciliation, and 13-week ML runway forecasts from one terminal.">
      <div style={{ marginBottom: "22px" }}>
        <h2
          style={{
            fontSize: "1.35rem",
            fontWeight: 700,
            color: "var(--as-text)",
            margin: "0 0 6px 0",
            letterSpacing: "-0.02em",
          }}
        >
          Sign in to ArthSphere
        </h2>
        <p style={{ fontSize: "0.84rem", color: "var(--as-text-muted)", margin: 0 }}>
          Enter your workspace credentials to open the terminal.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: "10px 12px",
            marginBottom: "18px",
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
        <div style={{ marginBottom: "16px" }}>
          <label htmlFor="login-email" style={labelStyle}>
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) {
                setFieldErrors((f) => ({ ...f, email: "" }));
              }
            }}
            placeholder="name@business.com"
            style={{
              ...inputStyle,
              padding: "10px 12px",
              fontSize: "0.92rem",
              borderColor: fieldErrors.email
                ? "var(--as-danger)"
                : "var(--as-border-strong)",
            }}
          />
          {fieldErrors.email && (
            <div style={{ color: "var(--as-danger)", fontSize: "0.75rem", marginTop: "4px" }}>
              {fieldErrors.email}
            </div>
          )}
        </div>

        <div style={{ marginBottom: "22px" }}>
          <label htmlFor="login-password" style={labelStyle}>
            Password
          </label>
          <div style={{ position: "relative" }}>
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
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
          {fieldErrors.password && (
            <div style={{ color: "var(--as-danger)", fontSize: "0.75rem", marginTop: "4px" }}>
              {fieldErrors.password}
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
          {submitting ? "Authenticating..." : "Sign In"}
        </button>
      </form>

      <div
        style={{
          marginTop: "22px",
          paddingTop: "16px",
          borderTop: "1px solid var(--as-border)",
          textAlign: "center",
          fontSize: "0.84rem",
          color: "var(--as-text-muted)",
        }}
      >
        Don&apos;t have a workspace?{" "}
        <Link
          to="/signup"
          style={{
            color: "var(--as-accent-text)",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          Create Business Account
        </Link>
      </div>
    </AuthSplitLayout>
  );
};

export default Login;
