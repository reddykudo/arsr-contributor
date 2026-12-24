import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { money, date, Loading, PageHeading } from "./Shared";
type Transaction = {
  orderId: string;
  appreciation: { name: string; amountInPaise: number };
  financials: {
    grossAppreciationInPaise: number;
    platformCommissionInPaise: number;
    netEarningsInPaise: number;
    currency: string;
  };
  appreciator: {
    name: string | null;
    phone: string | null;
    message: string | null;
    anonymous: boolean;
  };
  paymentStatus: string;
  createdAt: string;
  completedAt: string;
};
type TransactionPage = {
  transactions: Transaction[];
  pagination: { limit: number; hasMore: boolean; nextCursor: string | null };
};
export function TransactionsPage({
  onNavigate,
  onError,
}: {
  onNavigate: (path: string) => void;
  onError: (message: unknown) => void;
}) {
  const [page, setPage] = useState<TransactionPage | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(
    (nextCursor?: string | null, append = false) => {
      setLoadFailed(false);
      if (append) setLoadingMore(true);
      else setBusy(true);
      const query = new URLSearchParams({ limit: "20" });
      if (nextCursor) query.set("cursor", nextCursor);
      api<TransactionPage>(`/api/v1/contributors/me/transactions?${query}`)
        .then((result) => {
          setPage((existing) =>
            append && existing
              ? {
                  ...result,
                  transactions: [
                    ...existing.transactions,
                    ...result.transactions,
                  ],
                }
              : result,
          );
          setCursor(result.pagination.nextCursor);
        })
        .catch((failure: unknown) => {
          setLoadFailed(true);
          onError(failure);
        })
        .finally(() => {
          setBusy(false);
          setLoadingMore(false);
        });
    },
    [onError],
  );
  useEffect(() => {
    load();
  }, [load]);
  return (
    <>
      <PageHeading
        eyebrow="YOUR HISTORY"
        title="Transactions"
        subtitle="Review successful appreciation and the amounts recorded for each one."
        action={
          <button
            className="button button-secondary"
            disabled={busy || loadingMore}
            onClick={() => load()}
          >
            ↻ Refresh
          </button>
        }
      />
      <section className="panel transaction-panel">
        <div className="panel-heading">
          <div>
            <h2>Successful contributions</h2>
            <p>Most recent first · Values shown in INR</p>
          </div>
          {page && (
            <span className="count-pill">{page.transactions.length} shown</span>
          )}
        </div>
        {busy && !page ? (
          <Loading title="Loading transactions…" />
        ) : page?.transactions.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>APPRECIATOR</th>
                    <th>APPRECIATION</th>
                    <th>YOUR NET</th>
                    <th>COMPLETED</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {page.transactions.map((transaction) => (
                    <tr
                      key={transaction.orderId}
                      onClick={() =>
                        onNavigate(
                          `/contributor/transactions/${transaction.orderId}`,
                        )
                      }
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter")
                          onNavigate(
                            `/contributor/transactions/${transaction.orderId}`,
                          );
                      }}
                    >
                      <td>
                        <strong>
                          {transaction.appreciator.anonymous
                            ? "Anonymous"
                            : transaction.appreciator.name || "Appreciator"}
                        </strong>
                        <small>{transaction.appreciation.name}</small>
                      </td>
                      <td>
                        {money(transaction.financials.grossAppreciationInPaise)}
                      </td>
                      <td className="net-value">
                        {money(transaction.financials.netEarningsInPaise)}
                      </td>
                      <td>{date(transaction.completedAt)}</td>
                      <td className="row-arrow">→</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {page.pagination.hasMore && (
              <div className="load-more">
                <button
                  className="button button-secondary"
                  disabled={busy || loadingMore || !cursor}
                  onClick={() => load(cursor, true)}
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              </div>
            )}
          </>
        ) : page && !page.transactions.length ? (
          <div className="empty-state">
            <span>◌</span>
            <h3>No transactions yet</h3>
            <p>Successful contributions will appear here.</p>
          </div>
        ) : loadFailed ? (
          <div className="empty-state">
            <button className="button button-secondary" onClick={() => load()}>
              Try again
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}

export function TransactionDetailPage({
  orderId,
  onNavigate,
  onError,
}: {
  orderId: string;
  onNavigate: (path: string) => void;
  onError: (message: unknown) => void;
}) {
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    api<Transaction>(
      `/api/v1/contributors/me/transactions/${encodeURIComponent(orderId)}`,
    )
      .then((result) => {
        if (active) setTransaction(result);
      })
      .catch((failure: unknown) => {
        if (active) onError(failure);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, onError]);
  if (busy) return <Loading title="Loading transaction…" />;
  if (!transaction)
    return (
      <>
        <PageHeading eyebrow="TRANSACTION" title="Details" />
        <div className="empty-state">
          <h3>Transaction unavailable</h3>
          <p>This transaction could not be found.</p>
          <button
            className="button button-secondary"
            onClick={() => onNavigate("/contributor/transactions")}
          >
            Back to transactions
          </button>
        </div>
      </>
    );
  return (
    <>
      <button
        className="back-link"
        onClick={() => onNavigate("/contributor/transactions")}
      >
        ← Back to transactions
      </button>
      <PageHeading
        eyebrow="TRANSACTION DETAIL"
        title={transaction.appreciation.name}
        subtitle={`Completed ${date(transaction.completedAt)}`}
        action={<span className="status-pill">✓ Successful</span>}
      />
      <section className="panel detail-panel">
        <div className="detail-person">
          <span className="large-avatar">
            {transaction.appreciator.anonymous
              ? "A"
              : (transaction.appreciator.name || "A").charAt(0).toUpperCase()}
          </span>
          <div>
            <small>APPRECIATOR</small>
            <h2>
              {transaction.appreciator.anonymous
                ? "Anonymous"
                : transaction.appreciator.name || "Appreciator"}
            </h2>
            <p>Received {date(transaction.createdAt)}</p>
          </div>
        </div>
        <div className="detail-lines">
          <MoneyLine
            label="Appreciation"
            value={transaction.financials.grossAppreciationInPaise}
          />
          <MoneyLine
            label="Platform commission"
            value={transaction.financials.platformCommissionInPaise}
          />
          <MoneyLine
            label="Your net earnings"
            value={transaction.financials.netEarningsInPaise}
            strong
          />
        </div>
        <div className="info-note">
          <span>ⓘ</span>
          <p>Net earnings are not a confirmation of payout or settlement.</p>
        </div>
      </section>
      {!transaction.appreciator.anonymous &&
        (transaction.appreciator.phone || transaction.appreciator.message) && (
          <section className="panel appreciator-note">
            <div className="eyebrow">SHARED WITH YOU</div>
            {transaction.appreciator.phone && (
              <p>
                <small>Phone</small>
                {transaction.appreciator.phone}
              </p>
            )}
            {transaction.appreciator.message && (
              <p>
                <small>Message</small>
                {transaction.appreciator.message}
              </p>
            )}
          </section>
        )}
    </>
  );
}
function MoneyLine({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className={strong ? "money-line money-total" : "money-line"}>
      <span>{label}</span>
      <strong>{money(value)}</strong>
    </div>
  );
}
