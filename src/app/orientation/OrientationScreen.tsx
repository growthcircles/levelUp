"use client";

import { useState } from "react";

import {
  ArrowInlineIcon,
  BoltIcon,
  ClipboardCheckIcon,
  QuestionIcon,
} from "../../components/ui/Icons.tsx";

/**
 * The orientation screen, 5.1.4.
 *
 * Four plain statements, then one action. No tour, no carousel, no cards to
 * swipe: the learner is on a phone, probably on a break, and needs to know what
 * this is and how long it takes before they will commit to it.
 *
 * The wording follows 5.10.9 (why confidence is asked, in one line) and stays
 * short enough to survive translation into Arabic.
 */
export function OrientationScreen({
  firstName,
  reviewing = false,
}: {
  firstName: string;
  /** True when reached from Profile to read it again, so Start just returns. */
  reviewing?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function begin() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/learner/orientation", { method: "POST" });
      if (!res.ok) {
        setError("Could not save that. Check your signal and try again.");
        return;
      }
      // Deliberately a full document load. Home redirected here a moment ago,
      // so the client router cache can still hold that redirect; a hard load
      // always asks the server, which now sees orientation_seen_at set.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/home");
    } catch {
      setError("No connection. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <p className="eyebrow">Welcome{firstName ? `, ${firstName}` : ""}</p>
      <h1 style={{ fontSize: 28, lineHeight: 1.2, marginBottom: 10 }}>
        How to use this app
      </h1>
      <p className="lede" style={{ marginBottom: 18 }}>
        A short guide to what you will do each day at work.
      </p>

      <ul className="welcome-list" style={{ marginBottom: 18 }}>
        <li>
          <span className="welcome-icon welcome-icon-DailyChallenge">
            <BoltIcon size={18} />
          </span>
          <span>
            <strong>One check a day</strong>
            <span className="welcome-sub">
              Eight questions. About four minutes. You can do it on a work break.
            </span>
          </span>
        </li>
        <li>
          <span className="welcome-icon welcome-icon-confidence">
            <QuestionIcon size={18} />
          </span>
          <span>
            <strong>You tell us how sure you are</strong>
            <span className="welcome-sub">
              This helps the app learn what you really know and what you guessed.
            </span>
          </span>
        </li>
        <li>
          <span className="welcome-icon welcome-icon-mission">
            <ClipboardCheckIcon size={18} />
          </span>
          <span>
            <strong>One task to use at work</strong>
            <span className="welcome-sub">
              You send short evidence. A person checks it, or it is confirmed by
              the deadline.
            </span>
          </span>
        </li>
      </ul>

      <p className="fine-print" style={{ marginBottom: 16 }}>
        This is not an exam. A wrong answer does not count against you. It only
        helps the app choose what to show you next.
      </p>

      {error ? (
        <p className="card-error" role="alert" style={{ padding: 12, marginBottom: 12 }}>
          {error}
        </p>
      ) : null}

      <button type="button" className="btn-gradient" onClick={() => void begin()} disabled={busy}>
        {busy ? "One moment…" : reviewing ? "Back to today" : "Start"}{" "}
        <ArrowInlineIcon size={18} />
      </button>
    </main>
  );
}
