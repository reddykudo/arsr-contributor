import { useCallback, useEffect, useState } from "react";
import { LoginPage, PasswordPage } from "./Authentication";
import { DashboardPage } from "./Overview";
import { TransactionsPage, TransactionDetailPage } from "./History";
import { ProfilePage } from "./Profile";
import { createRoot } from "react-dom/client";
import "./contributor.css";
import "./contributor-adjustments.css";
import { BankAccounts } from "./BankAccounts";
import {
  clearRequests,
  api,
  ApiFailure,
  getCsrf,
  csrfHeaderFor,
  type Csrf,
} from "./api";
type Session = { authenticated: boolean };
function App() {
  const [route, setRoute] = useState(location.pathname.replace(/\/$/, ""));
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    addEventListener("pageshow", restore);
    const onPop = () => setRoute(location.pathname.replace(/\/$/, ""));
    addEventListener("popstate", onPop);
    return () => {
      removeEventListener("popstate", onPop);
      removeEventListener("pageshow", restore);
    };
  }, []);
  return <ContributorApp route={route} setRoute={setRoute} />;
}

function ContributorApp({
  route,
  setRoute,
}: {
  route: string;
  setRoute: (path: string) => void;
}) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [csrf, setCsrf] = useState<Csrf | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const navigate = useCallback(
    (path: string) => {
      history.pushState({}, "", path);
      setRoute(path);
      setError("");
      setNotice("");
    },
    [setRoute],
  );
  useEffect(() => {
    setError("");
  }, [route]);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  function checkSession() {
    setSessionUnavailable(false);
    setError("");
    setSessionAttempt((attempt) => attempt + 1);
  }
  useEffect(() => {
    let current = true;
    api<Session>("/api/v1/contributors/session", {
      signal: AbortSignal.timeout(12000),
    })
      .then((session) => {
        if (!current) return;
        if (typeof session?.authenticated !== "boolean")
          throw new Error("Invalid session response");
        setAuthenticated(session.authenticated);
      })
      .catch(() => {
        if (current) setSessionUnavailable(true);
      });
    return () => {
      current = false;
    };
  }, [sessionAttempt]);

  const handleFeatureError = useCallback(
    (failure: unknown) => {
      if (failure instanceof DOMException && failure.name === "AbortError")
        return;
      if (failure instanceof ApiFailure && failure.status === 401) {
        clearRequests();
        setAuthenticated(false);
        setCsrf(null);
        navigate("/contributor/login");
        setNotice("Session expired. Please sign in again.");
        return;
      }
      if (
        failure instanceof ApiFailure &&
        failure.read &&
        failure.status === 403 &&
        route !== "/contributor/password"
      ) {
        navigate("/contributor/password");
        setNotice("Your password must be changed before you can continue.");
        return;
      }
      if (failure instanceof ApiFailure && failure.status === 403)
        setCsrf(null);
      setError(
        typeof failure === "string"
          ? failure
          : failure instanceof Error
            ? failure.message
            : "Please try again.",
      );
    },
    [navigate, route],
  );
  async function login(email: string, password: string) {
    setBusy(true);
    setError("");
    try {
      const currentCsrf = csrf ?? (await getCsrf());
      setCsrf(currentCsrf);
      await api<Session>("/api/v1/contributors/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [currentCsrf.headerName]: currentCsrf.token,
        },
        body: JSON.stringify({ email, password }),
      });
      setSessionUnavailable(false);
      setCsrf(null);
      setAuthenticated(true);
      navigate("/contributor/dashboard");
      setCsrf(await getCsrf());
    } catch (failure) {
      setCsrf(null);
      setError(failure instanceof Error ? failure.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setError("");
    try {
      const currentCsrf = csrf ?? (await getCsrf());
      await api<void>("/api/v1/contributors/logout", {
        method: "POST",
        headers: csrfHeaderFor(currentCsrf),
      });
      clearRequests();
      setAuthenticated(false);
      setCsrf(null);
      navigate("/contributor/login");
    } catch (failure) {
      setCsrf(null);
      handleFeatureError(failure);
    } finally {
      setBusy(false);
    }
  }
  const isLogin = route === "/contributor/login" || route === "/";
  useEffect(() => {
    if (authenticated === false && !isLogin) navigate("/contributor/login");
    if (authenticated === true && isLogin) navigate("/contributor/dashboard");
  }, [authenticated, isLogin, navigate]);
  if (!isLogin && authenticated === null && sessionUnavailable)
    return (
      <main className="loading-screen">
        <h2>Can’t check your session</h2>
        <p>
          The service may be temporarily unavailable. Your sign-in state is
          unchanged.
        </p>
        <button className="button button-secondary" onClick={checkSession}>
          Try again
        </button>
      </main>
    );
  if (!isLogin && authenticated === null)
    return (
      <main className="loading-screen">
        <span className="spinner" />
        <p>Checking your session…</p>
      </main>
    );
  if (
    (authenticated === false && !isLogin) ||
    (authenticated === true && isLogin)
  )
    return (
      <main className="loading-screen">
        <span className="spinner" />
        <p>Opening your contributor space…</p>
      </main>
    );

  const title = route.includes("transactions/")
    ? "Transaction details"
    : route.includes("transactions")
      ? "Transactions"
      : route === "/contributor/bank"
        ? "Bank accounts"
        : route.includes("profile")
          ? "Your profile"
          : route.includes("password")
            ? "Password"
            : "Dashboard";
  return (
    <div className="app-shell">
      {authenticated && (
        <aside className="sidebar">
          <a
            className="brand"
            href="/contributor/dashboard"
            onClick={(event) => {
              event.preventDefault();
              navigate("/contributor/dashboard");
            }}
          >
            <span className="brand-mark">A</span>
            <span>
              ARSR<span className="brand-dot">.</span>
              <small>CONTRIBUTOR</small>
            </span>
          </a>
          <div className="side-label">YOUR SPACE</div>
          <NavItem
            path="/contributor/dashboard"
            active={route === "/contributor/dashboard"}
            onNavigate={navigate}
            icon="▦"
          >
            Overview
          </NavItem>
          <NavItem
            path="/contributor/transactions"
            active={route.includes("transactions")}
            onNavigate={navigate}
            icon="↗"
          >
            Transactions
          </NavItem>
          <NavItem
            path="/contributor/profile"
            active={route === "/contributor/profile"}
            onNavigate={navigate}
            icon="◉"
          >
            Profile
          </NavItem>
          <NavItem
            path="/contributor/bank"
            active={route === "/contributor/bank"}
            onNavigate={navigate}
            icon="₹"
          >
            Bank
          </NavItem>
          <NavItem
            path="/contributor/password"
            active={route === "/contributor/password"}
            onNavigate={navigate}
            icon="⌑"
          >
            Password
          </NavItem>
          <div className="sidebar-bottom">
            <div className="secure-note">
              <span>◈</span>
              <p>
                Your account is private.
                <br />
                Your earnings are yours.
              </p>
            </div>
            <button className="logout-button" onClick={logout} disabled={busy}>
              ↗ <span>Sign out</span>
            </button>
          </div>
        </aside>
      )}
      <main className="main-area">
        {authenticated && (
          <header className="topbar">
            <div className="mobile-brand">
              ARSR<span>.</span>
            </div>
            <div className="topbar-title">
              Contributor portal <span>/</span> {title}
            </div>
            <button
              type="button"
              className="mobile-exit"
              onClick={logout}
              disabled={busy}
            >
              Sign out
            </button>
            <div className="account-chip">
              <span className="account-avatar">C</span>
              <span>Contributor</span>
            </div>
          </header>
        )}
        <div className={authenticated ? "page-content" : "login-wrap"}>
          {authenticated && error && (
            <div className="alert alert-error" role="alert">
              <span>!</span>
              {error}
              <button aria-label="Dismiss message" onClick={() => setError("")}>
                ×
              </button>
            </div>
          )}
          {notice && (
            <div className="alert alert-success" role="status">
              ✓ {notice}
              <button
                aria-label="Dismiss message"
                onClick={() => setNotice("")}
              >
                ×
              </button>
            </div>
          )}
          {!authenticated ? (
            <LoginPage
              onLogin={login}
              busy={busy}
              checking={authenticated === null && !sessionUnavailable}
            >
              {error ? (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              ) : (
                sessionUnavailable && (
                  <div className="alert alert-error" role="status">
                    Sign-in service unavailable.{" "}
                    <button
                      type="button"
                      onClick={checkSession}
                      disabled={busy}
                    >
                      Retry
                    </button>
                  </div>
                )
              )}
            </LoginPage>
          ) : route === "/contributor/dashboard" ? (
            <DashboardPage onNavigate={navigate} onError={handleFeatureError} />
          ) : route === "/contributor/transactions" ? (
            <TransactionsPage
              onNavigate={navigate}
              onError={handleFeatureError}
            />
          ) : route.startsWith("/contributor/transactions/") ? (
            <TransactionDetailPage
              key={route}
              orderId={route.split("/").at(-1) ?? ""}
              onNavigate={navigate}
              onError={handleFeatureError}
            />
          ) : route === "/contributor/profile" ? (
            <ProfilePage
              csrf={csrf}
              onCsrf={setCsrf}
              onError={handleFeatureError}
              onNotice={setNotice}
            />
          ) : route === "/contributor/bank" ? (
            <BankAccounts onError={handleFeatureError} />
          ) : route === "/contributor/password" ? (
            <PasswordPage
              csrf={csrf}
              onError={handleFeatureError}
              onNotice={setNotice}
              onSignedOut={() => {
                clearRequests();
                setAuthenticated(false);
                setCsrf(null);
                navigate("/contributor/login");
                setNotice("Password changed. Sign in with your new password.");
              }}
            />
          ) : (
            <NotFound onNavigate={navigate} />
          )}
        </div>
      </main>
    </div>
  );
}

function NavItem({
  path,
  active,
  onNavigate,
  icon,
  children,
}: {
  path: string;
  active: boolean;
  onNavigate: (path: string) => void;
  icon: string;
  children: string;
}) {
  return (
    <a
      aria-current={active ? "page" : undefined}
      className={`nav-item ${active ? "active" : ""}`}
      href={path}
      onClick={(event) => {
        event.preventDefault();
        onNavigate(path);
      }}
    >
      <span className="nav-icon">{icon}</span>
      {children}
      {active && <span className="nav-indicator" />}
    </a>
  );
}

function NotFound({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <div className="empty-state">
      <h3>Page not found</h3>
      <button
        className="button button-secondary"
        onClick={() => onNavigate("/contributor/dashboard")}
      >
        Back to overview
      </button>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
