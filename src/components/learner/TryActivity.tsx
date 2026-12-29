"use client";

import Link from "next/link";
import { useState } from "react";

interface TryActivityView {
  id: string;
  title: string;
  instructions: string;
  issueOptions: string[] | null;
}

const STATUS_OPTIONS = [
  { value: "completed", label: "Completed" },
  { value: "tried_need_help", label: "Tried, but need help" },
  { value: "unable", label: "Could not complete" },
];

/**
 * The TRY activity, spec section 5.
 *
 * Records a required completion status and issue selection, plus an optional
 * short note (max 250 characters). No photo is required for TRY.
 */
export function TryActivity({
  courseId,
  activity,
  alreadySubmitted,
}: {
  courseId: string;
  activity: TryActivityView | null;
  alreadySubmitted: boolean;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [issue, setIssue] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(alreadySubmitted);

  if (!activity) {
    return (
      <section className="card">
        <p className="eyebrow">TRY</p>
        <h1>No TRY activity for this course</h1>
        <Link className="btn-gradient" href={`/courses/${courseId}`}>
          Back to the course
        </Link>
      </section>
    );
  }

  const issues = activity.issueOptions ?? [];
  const canSend = !busy && status !== null && (issues.length === 0 || issue !== null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/activities/try", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: activity.id,
          completionStatus: status,
          issueType: issue,
          note,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save. Try again.");
        return;
      }
      setDone(true);
    } catch {
      setError("No connection. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className="card">
        <p className="eyebrow">TRY complete</p>
        <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 10 }}>Thank you</h1>
        <p className="muted">Your TRY response has been saved.</p>
        <Link className="btn-gradient" href={`/courses/${courseId}`}>
          Back to the course
        </Link>
      </section>
    );
  }

  return (
    <section className="card">
      <p className="eyebrow">TRY</p>
      <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 10 }}>{activity.title}</h1>
      <p className="muted" style={{ marginBottom: 16 }}>{activity.instructions}</p>

      <h2 style={{ fontSize: "var(--text-lg)" }}>How did it go?</h2>
      <div role="group" aria-label="How did it go?">
        {STATUS_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={status === option.value ? "opt-card is-chosen" : "opt-card"}
            onClick={() => setStatus(option.value)}
            aria-pressed={status === option.value}
          >
            <span className="opt-text">{option.label}</span>
          </button>
        ))}
      </div>

      <h2 style={{ fontSize: "var(--text-lg)" }}>What did you find?</h2>
      <div role="group" aria-label="What did you find?">
        {issues.map((option) => (
          <button
            key={option}
            type="button"
            className={issue === option ? "opt-card is-chosen" : "opt-card"}
            onClick={() => setIssue(option)}
            aria-pressed={issue === option}
          >
            <span className="opt-text">{option}</span>
          </button>
        ))}
      </div>

      <label htmlFor="try-note" style={{ fontWeight: 750, color: "var(--navy)" }}>
        Anything to add? (optional)
      </label>
      <textarea
        id="try-note"
        rows={3}
        maxLength={250}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="A short note (optional)"
      />
      <p className="char-count">{note.trim().length} of 250 characters maximum.</p>

      {error ? (
        <p className="card-error" role="alert" style={{ padding: 12 }}>{error}</p>
      ) : null}

      <button
        type="button"
        className="btn-gradient"
        onClick={() => void submit()}
        disabled={!canSend}
      >
        {busy ? "Sending…" : "Send"}
      </button>
      <p style={{ marginTop: 10 }}>
        <Link href={`/courses/${courseId}`}>Back to the course</Link>
      </p>
    </section>
  );
}
