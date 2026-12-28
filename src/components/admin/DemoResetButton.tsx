"use client";

import { useState } from "react";

/**
 * One-tap demo progress reset for the admin console (owner decision, Dec 2026).
 *
 * Calls /api/admin/demo-reset, which clears ONLY the demo learner's learning
 * rows — seeded leaderboard colleagues live under their own learner ids and
 * are never touched, so the Leaderboard stays populated across resets.
 */
export function DemoResetButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function reset() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/demo-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; learner?: string };
      if (!res.ok || !data.ok) {
        setMessage(data.error ?? "Reset failed.");
      } else {
        setMessage(`Reset complete for ${data.learner ?? "the demo learner"}. Ready for the next demo.`);
      }
    } catch {
      setMessage("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Demo tools</h2>
      <p className="muted">
        Clears the demo learner&apos;s progress (attempts, points, streak,
        missions) so the next presentation starts fresh. Seeded leaderboard
        colleagues are NOT affected.
      </p>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void reset()}
        disabled={busy}
      >
        {busy ? "Resetting…" : "Reset demo progress"}
      </button>
      {message ? (
        <p className="muted" role="status" style={{ marginTop: 10 }}>
          {message}
        </p>
      ) : null}
    </section>
  );
}