"use client";

import { useState } from "react";
import type { CSSProperties } from "react";

/**
 * Reset demo progress from the profile page (owner decision, Dec 2026).
 *
 * Scrubs the signed-in learner's progress so the next demo starts fresh, then
 * returns to the course introduction. Seeded leaderboard colleagues are not
 * affected.
 */
export function DemoResetProfile({ hue = 220 }: { hue?: number }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function reset() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        programmeId?: string | null;
      };
      if (!res.ok || !data.ok) {
        setMessage(data.error ?? "Reset failed. Try again.");
        return;
      }
      // Back to the course introduction for the next demo.
      window.location.assign(data.programmeId ? `/courses/${data.programmeId}` : "/home");
    } catch {
      setMessage("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="card welcome-card has-art"
      style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
    >
      <h2>Reset demo progress</h2>
      <p className="muted">
        Clears this learner&apos;s progress (answers, points, streak, missions, TRY
        and SHOW) so the next presentation starts fresh. Seeded leaderboard
        colleagues are not affected.
      </p>
      {!confirming ? (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setConfirming(true)}
          disabled={busy}
        >
          Reset demo progress
        </button>
      ) : (
        <div role="alertdialog" aria-label="Reset this demo?">
          <p>
            <strong>
              Reset this demo? All learner progress, answers and submissions will
              be cleared.
            </strong>
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void reset()}
              disabled={busy}
            >
              {busy ? "Resetting…" : "Yes, reset"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setConfirming(false)}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {message ? (
        <p className="muted" role="status" style={{ marginTop: 10 }}>
          {message}
        </p>
      ) : null}
    </section>
  );
}
