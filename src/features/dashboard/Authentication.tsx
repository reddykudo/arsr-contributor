import { useState, type FormEvent, type ReactNode } from "react";
import { api, getCsrf, csrfHeaderFor, type Csrf } from "./api";
import { PageHeading } from "./Shared";
export function LoginPage({
  onLogin,
  busy,
  checking,
  children,
}: {
  checking: boolean;
  children: ReactNode;
  onLogin: (email: string, password: string) => void;
  busy: boolean;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <section className="login-card">
      <div className="login-brand">
        ARSR<span>.</span>
      </div>
      <div className="eyebrow">CONTRIBUTOR PORTAL</div>
      <h1>Welcome back.</h1>
      <p className="muted">
        Sign in to manage your profile and view your appreciation.
      </p>
      {children}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !checking) onLogin(email, password);
        }}
      >
        <label>
          Email address
          <input
            type="email"
            autoComplete="username"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
          />
        </label>
        <button
          className="button button-primary button-wide"
          disabled={busy || checking}
        >
          {checking ? "Checking session…" : busy ? "Signing in…" : "Sign in"}
          <span>→</span>
        </button>
      </form>
      <p className="login-foot">
        Access is provided by your platform operator.
      </p>
    </section>
  );
}

export function PasswordPage({
  csrf,
  onError,
  onNotice,
  onSignedOut,
}: {
  csrf: Csrf | null;
  onError: (message: unknown) => void;
  onNotice: (message: string) => void;
  onSignedOut: () => void;
}) {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    onError("");
    if ([...newPassword].length < 15 || [...newPassword].length > 128) {
      onError("Use 15–128 characters.");
      return;
    }
    if (newPassword !== confirmation) {
      onError("The new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const token = csrf ?? (await getCsrf());
      await api<void>("/api/v1/contributors/me/password", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...csrfHeaderFor(token),
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onNotice("Password changed. Sign in with your new password.");
      onSignedOut();
    } catch (failure) {
      onError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="ACCOUNT SECURITY"
        title="Change password"
        subtitle="Choose a strong password you don’t use elsewhere."
      />
      <section className="panel password-panel">
        <form onSubmit={submit}>
          <label>
            Current password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => setCurrent(event.target.value)}
            />
          </label>
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              minLength={15}
              maxLength={256}
              required
              aria-describedby="password-help"
              value={newPassword}
              onChange={(event) => setNew(event.target.value)}
            />
          </label>
          <small id="password-help">
            Use 15–128 characters. Spaces are allowed.
          </small>
          <label>
            Confirm new password
            <input
              type="password"
              autoComplete="new-password"
              minLength={15}
              maxLength={256}
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </label>
          <div className="info-note">
            <span>ⓘ</span>
            <p>
              Changing your password signs out other sessions, including this
              one.
            </p>
          </div>
          <button className="button button-primary" disabled={busy}>
            {busy ? "Updating…" : "Update password"}
          </button>
        </form>
      </section>
    </>
  );
}
