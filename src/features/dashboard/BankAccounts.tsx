import { useEffect, useState, type FormEvent } from "react";
import { api, csrfHeaderFor, getCsrf } from "./api";

const path = "/api/v1/contributors/me/payment-accounts";
type Account = {
  paymentAccountId: string;
  accountNumberLastFour: string;
  ifscCode: string;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED";
  status: "ACTIVE" | "INACTIVE" | "BLOCKED";
  createdAt: string;
};
type Accounts = { paymentAccounts: Account[]; paymentEligible: boolean };

export function BankAccounts({
  onError,
}: {
  onError: (failure: unknown) => void;
}) {
  const [history, setHistory] = useState<Accounts>();
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setHistory(undefined);
    api<Accounts>(path, { signal: controller.signal })
      .then(setHistory)
      .catch((error) => {
        if (controller.signal.aborted) return;
        setFailed(true);
        onError(error);
      });
    return () => controller.abort();
  }, [reload, onError]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const details = new FormData(form);
    setNotice("");
    onError("");
    if (details.get("accountNumber") !== details.get("confirmAccountNumber")) {
      onError("Account numbers must match exactly.");
      return;
    }
    setSaving(true);
    try {
      const token = await getCsrf();
      await api(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...csrfHeaderFor(token),
        },
        body: JSON.stringify({
          accountHolderName: String(details.get("accountHolderName")).trim(),
          accountNumber: details.get("accountNumber"),
          confirmAccountNumber: details.get("confirmAccountNumber"),
          ifscCode: String(details.get("ifscCode")).toUpperCase(),
        }),
      });
      form.reset();
      setNotice(
        "Submitted for operator verification. Your existing active account stays in use until approval.",
      );
      setReload((value) => value + 1);
    } catch (error) {
      onError(error);
      setNotice("Check the account list before submitting again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <h1>Bank accounts</h1>
      <p role="status">{notice}</p>
      <section className="panel bank">
        <h2>Payment eligibility</h2>
        <button
          className="text-button"
          disabled={saving}
          onClick={() => {
            onError("");
            setReload((value) => value + 1);
          }}
        >
          Refresh accounts
        </button>
        {!history && (
          <p>
            {failed
              ? "Accounts unavailable. Try refreshing."
              : "Loading accounts…"}
          </p>
        )}
        {history && (
          <>
            <p>
              {history.paymentEligible
                ? "Eligible for appreciation payments"
                : "Currently ineligible for appreciation payments"}
            </p>
            {!history.paymentAccounts.length && (
              <p>No accounts submitted yet.</p>
            )}
            {history.paymentAccounts.map((account) => (
              <article key={account.paymentAccountId}>
                <strong>
                  Ending in {account.accountNumberLastFour} · {account.ifscCode}
                </strong>
                <p>
                  {account.verificationStatus} · {account.status}
                </p>
                <small>
                  Submitted{" "}
                  {new Date(account.createdAt).toLocaleDateString("en-IN")}
                </small>
              </article>
            ))}
          </>
        )}
      </section>
      {history && (
        <form
          className="panel bank"
          onSubmit={submit}
          autoComplete="off"
          method="post"
        >
          <h2>Submit a new account</h2>
          <p>Only an operator can verify and activate an account.</p>
          <label>
            Account holder name
            <input
              required
              name="accountHolderName"
              maxLength={150}
              pattern=".*\S.*"
            />
          </label>
          <label>
            Account number
            <input
              required
              name="accountNumber"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{9,18}"
              maxLength={18}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirm account number
            <input
              required
              name="confirmAccountNumber"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{9,18}"
              maxLength={18}
              autoComplete="new-password"
            />
          </label>
          <label>
            IFSC code
            <input
              required
              name="ifscCode"
              pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}"
              maxLength={11}
            />
          </label>
          <button className="button button-primary" disabled={saving}>
            {saving ? "Submitting…" : "Submit for verification"}
          </button>
        </form>
      )}
    </>
  );
}
