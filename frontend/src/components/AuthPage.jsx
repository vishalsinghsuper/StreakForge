import React, { useState } from "react";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import GlassCard from "./ui/GlassCard";
import LampEffect from "./ui/LampEffect";

/**
 * AuthPage — Open entry with any User ID and Password (no authentication gate).
 * Users enter a User ID of their choice and any password to enter StreakForge immediately.
 */
export default function AuthPage({ onAuthed, onBack, api }) {
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmedId = userId.trim();
    if (!trimmedId) {
      setError("Please enter a User ID.");
      return;
    }
    setBusy(true);
    setError("");

    try {
      const data = await api.login({
        username: trimmedId,
        password,
      });
      api.setToken(data.token);
      onAuthed(data.user);
    } catch (err) {
      setError(err.message || "Could not open workspace.");
    } finally {
      setBusy(false);
    }
  }

  /* StreakForge logo SVG */
  const LogoSVG = () => (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="28" height="28">
      <path d="M16 2L4 8V24L16 30L28 24V8L16 2Z" fill="#fff" fillOpacity="0.16" />
      <path d="M16 4.5L6.5 9.25V22.75L16 27.5L25.5 22.75V9.25L16 4.5Z" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 11V21" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M11 14V18" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M21 13V19" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );

  return (
    <>
      <LampEffect />
      <main className="auth-page">
        {/* Left: Brand Intro */}
        <section className="auth-intro">
          {onBack && (
            <button
              onClick={onBack}
              className="auth-back-btn"
              aria-label="Back to home"
            >
              ← Back to Home
            </button>
          )}
          <div className="brand-mark">
            <LogoSVG />
          </div>
          <h1>Enter the Forge.</h1>
          <p>
            Build your day like a quest: sharpen your habits, clear your events,
            bank your notes, and watch discipline turn into streak power.
          </p>
        </section>

        {/* Right: Open Entry Panel */}
        <GlassCard variant="elevated" className="auth-panel">
          <div className="auth-logo-row">
            <div className="auth-logo-box"><LogoSVG /></div>
            <span className="auth-logo-text">StreakForge</span>
          </div>

          <h2 className="auth-heading">Welcome</h2>
          <p className="auth-subtitle">
            Choose any User ID and password to enter immediately — no sign-up or verification needed.
          </p>

          <form onSubmit={handleSubmit}>
            <div className="auth-input-group">
              <label htmlFor="auth-userid">User ID</label>
              <input
                id="auth-userid"
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="Choose any User ID (e.g., alex_01)"
                autoComplete="username"
                autoCapitalize="none"
                required
              />
            </div>

            <div className="auth-input-group">
              <label htmlFor="auth-password">Password</label>
              <div className="auth-input-wrapper">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter any password"
                  autoComplete="current-password"
                  required
                  className="auth-password-input"
                />
                <button
                  type="button"
                  className="auth-toggle-password"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Toggle password visibility"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && <div className="error">{error}</div>}

            <button
              type="submit"
              className="auth-submit-btn"
              disabled={busy}
            >
              {busy ? (
                <>
                  <span className="auth-spinner" />
                  Entering...
                </>
              ) : (
                <>
                  Enter StreakForge
                  <ArrowRight size={18} />
                </>
              )}
            </button>

            <p className="auth-subtitle" style={{ fontSize: "0.78rem", margin: "1rem 0 0", textAlign: "center" }}>
              Your habits, events, and notes are saved locally on this device under your User ID.
            </p>
          </form>
        </GlassCard>
      </main>
    </>
  );
}
