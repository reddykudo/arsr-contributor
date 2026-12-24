import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { money, Loading, PageHeading, RetryPanel } from "./Shared";
type Totals = {
  currency: string;
  transactionCount: number;
  grossAppreciationInPaise: number;
  platformCommissionInPaise: number;
  netEarningsInPaise: number;
};
type Dashboard = { lifetime: Totals; currentMonth: Totals };
export function DashboardPage({
  onNavigate,
  onError,
}: {
  onNavigate: (path: string) => void;
  onError: (message: unknown) => void;
}) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState(true);
  const load = useCallback(() => {
    setBusy(true);
    api<Dashboard>("/api/v1/contributors/me/dashboard")
      .then((result) => {
        for (const totals of [result.lifetime, result.currentMonth]) {
          if (
            totals?.currency !== "INR" ||
            ![
              totals.transactionCount,
              totals.grossAppreciationInPaise,
              totals.platformCommissionInPaise,
              totals.netEarningsInPaise,
            ].every(Number.isSafeInteger)
          ) {
            throw new Error("Earnings are unavailable. Try again.");
          }
        }
        setDashboard(result);
      })
      .catch((failure: unknown) => onError(failure))
      .finally(() => setBusy(false));
  }, [onError]);
  useEffect(() => {
    load();
  }, [load]);
  if (busy && !dashboard) return <Loading title="Loading your overview…" />;
  if (!dashboard) return <RetryPanel onRetry={load} />;
  const metrics = [
    {
      label: "Total appreciated",
      value: money(dashboard.lifetime.grossAppreciationInPaise),
      detail: `${dashboard.lifetime.transactionCount} successful contributions`,
      icon: "↗",
    },
    {
      label: "Platform commission",
      value: money(dashboard.lifetime.platformCommissionInPaise),
      detail: "Across completed contributions",
      icon: "◇",
    },
    {
      label: "Your net earnings",
      value: money(dashboard.lifetime.netEarningsInPaise),
      detail: "Before any settlement",
      icon: "✳",
    },
  ];
  return (
    <>
      <PageHeading
        eyebrow="YOUR IMPACT"
        title="Overview"
        subtitle="A clear view of the appreciation you’ve received."
        action={
          <button
            className="button button-secondary"
            onClick={() => onNavigate("/contributor/transactions")}
          >
            View transactions <span>→</span>
          </button>
        }
      />
      {busy && <div className="inline-loading">Refreshing…</div>}
      <div className="metric-grid">
        {metrics.map((metric) => (
          <article className="metric-card" key={metric.label}>
            <div className="metric-top">
              <span>{metric.label}</span>
              <span className="metric-icon">{metric.icon}</span>
            </div>
            <strong>{metric.value}</strong>
            <small>{metric.detail}</small>
          </article>
        ))}
      </div>
      <section className="month-card">
        <div>
          <div className="eyebrow">THIS MONTH</div>
          <h2>Current month at a glance</h2>
          <p className="muted">
            Based on completed contributions in India Standard Time.
          </p>
        </div>
        <div className="month-stats">
          <div>
            <small>Contributions</small>
            <strong>{dashboard.currentMonth.transactionCount}</strong>
          </div>
          <div>
            <small>Appreciation</small>
            <strong>
              {money(dashboard.currentMonth.grossAppreciationInPaise)}
            </strong>
          </div>
          <div>
            <small>Commission</small>
            <strong>
              {money(dashboard.currentMonth.platformCommissionInPaise)}
            </strong>
          </div>
          <div>
            <small>Net earnings</small>
            <strong>{money(dashboard.currentMonth.netEarningsInPaise)}</strong>
          </div>
        </div>
      </section>
      <div className="info-note">
        <span>ⓘ</span>
        <p>
          Net earnings show your share after platform commission. They don’t
          indicate payout or settlement status.
        </p>
      </div>
    </>
  );
}
