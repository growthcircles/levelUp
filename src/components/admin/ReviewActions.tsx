"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Action = "accept" | "reject" | "downgrade";

/**
 * The accept, reject and downgrade controls, 6.7.
 *
 * Rejection needs a written reason before it is sent, because a learner who is
 * told nothing cannot improve. A downgrade applies to an auto accepted item
 * that a reviewer disagrees with.
 */
export function ReviewActions({
  submissionId,
  allowDowngrade = false,
}: {
  submissionId: string;
  allowDowngrade?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [needsReason, setNeedsReason] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(action: Action) {
    if (needsReason && !needsReason) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId, action, reason }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save the decision.");
        return;
      }
      router.refresh();
    } catch {
      setError("No connection. The decision is not saved.");
    } finally {
      setBusy(false);
      setNeedsReason(null);
    }
  }

  function start(action: Action) {
    if (action === "reject" || action === "downgrade") {
      setNeedsReason(action);
      return;
    }
    void decide(action);
  }

  return (
    <div>
      {!needsReason ? (
        <div className="confidence-row">
          <button
            type="button"
            className="btn btn-confirm"
            onClick={() => start("accept")}
            disabled={busy}
          >
            Accept
          </button>
          <button
            type="button"
            className="btn btn-confirm"
            onClick={() => start("reject")}
            disabled={busy}
          >
            Reject
          </button>
          {allowDowngrade ? (
            <button
              type="button"
              className="btn btn-confirm"
              onClick={() => start("downgrade")}
              disabled={busy}
            >
              Downgrade
            </button>
          ) : null}
        </div>
      ) : (
        <div>
          <label htmlFor={`reason-${submissionId}`}>
            Reason for {needsReason} (at least 10 characters)
          </label>
          <textarea
            id={`reason-${submissionId}`}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="confidence-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => needsReason && void decide(needsReason)}
              disabled={busy || reason.trim().length < 10}
            >
              {busy ? "Saving…" : "Confirm"}
            </button>
            <button
              type="button"
              className="btn btn-confirm"
              onClick={() => {
                setNeedsReason(null);
                setReason("");
              }}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {error ? (
        <p className="muted" role="alert" style={{ color: "var(--red-deep)" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}