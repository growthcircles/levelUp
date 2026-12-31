"use client";

import { useState } from "react";

import type { WeekSurvey } from "../../lib/content/onboard-course.ts";

interface SavedAnswers {
  /** The week (lesson) the answers were given for. */
  week?: string;
  mood?: string;
  support?: string;
  note?: string;
}

/**
 * Read a previously saved survey (JSON in the reflection body) — but only when
 * it was given for THIS week's questions. One check-in is kept per calendar
 * week; in a demo run two lessons can fall in the same week with different
 * survey questions, and last week's answers must not sit under the wrong ones.
 */
function parseSaved(savedBody: string, weekLabel: string): SavedAnswers {
  if (!savedBody) return {};
  try {
    const parsed = JSON.parse(savedBody) as SavedAnswers;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed.week === weekLabel ? parsed : {};
  } catch {
    // Older plain-text reflections are not tied to a week's survey; start blank.
    return {};
  }
}

/**
 * The weekly check-in for LevelUp Onboard: a short three-question survey —
 * how the week felt, whether support is there, and an open note. Stored in
 * `reflections` (one per learner, week); saving again replaces this week's
 * answers, and the form comes back filled in for the week.
 */
export function WeeklyCheckIn({
  courseId,
  weekLabel,
  survey,
  savedBody,
}: {
  courseId: string;
  /** The week (lesson) the survey belongs to. */
  weekLabel: string;
  survey: WeekSurvey;
  /** The answers already saved this week (JSON), or "" when there are none. */
  savedBody: string;
}) {
  const initial = parseSaved(savedBody, weekLabel);
  const [mood, setMood] = useState<string | null>(initial.mood ?? null);
  const [support, setSupport] = useState<string | null>(initial.support ?? null);
  const [note, setNote] = useState(initial.note ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(
    Boolean(initial.mood && initial.support) || initial.note !== undefined,
  );
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const complete = mood !== null && support !== null;

  const save = async () => {
    setBusy(true);
    setError(null);
    setJustSaved(false);
    try {
      const body = JSON.stringify({ week: weekLabel, mood, support, note: note.trim() });
      const res = await fetch("/api/reflections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, body }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save. Try again.");
        return;
      }
      setSaved(true);
      setJustSaved(true);
    } catch {
      setError("No connection. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="onboard-tile">
      <p className="onboard-tile-pill">WEEKLY CHECK-IN{saved ? " · SAVED" : ""}</p>
      <h2>{weekLabel}</h2>

      <h3>{survey.mood.question}</h3>
      <div role="group" aria-label={survey.mood.question}>
        {survey.mood.options.map((option) => (
          <button
            key={option}
            type="button"
            className={mood === option ? "onboard-opt is-chosen" : "onboard-opt"}
            aria-pressed={mood === option}
            onClick={() => {
              setMood(option);
              setJustSaved(false);
            }}
          >
            <span className="opt-text">{option}</span>
          </button>
        ))}
      </div>

      <h3>{survey.support.question}</h3>
      <div role="group" aria-label={survey.support.question}>
        {survey.support.options.map((option) => (
          <button
            key={option}
            type="button"
            className={support === option ? "onboard-opt is-chosen" : "onboard-opt"}
            aria-pressed={support === option}
            onClick={() => {
              setSupport(option);
              setJustSaved(false);
            }}
          >
            <span className="opt-text">{option}</span>
          </button>
        ))}
      </div>

      <label htmlFor="weekly-checkin-note" style={{ display: "block", marginTop: 14 }}>
        {survey.note.question}
      </label>
      <textarea
        id="weekly-checkin-note"
        className="onboard-note"
        rows={3}
        maxLength={300}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setJustSaved(false);
        }}
        placeholder="A few lines, if you want to add something"
      />
      <p className="char-count">{note.trim().length} of 300 characters maximum.</p>

      {error ? (
        <p className="card-error" role="alert" style={{ padding: 12 }}>
          {error}
        </p>
      ) : null}
      {justSaved ? (
        <p className="muted" role="status">
          Saved — thank you. You can come back and update your answers any time this week.
        </p>
      ) : null}
      <button
        type="button"
        className="onboard-cta"
        onClick={() => void save()}
        disabled={busy || !complete}
      >
        {busy ? "Saving…" : saved ? "Update check-in" : "Save check-in"}
      </button>
      {!complete ? (
        <p className="muted" style={{ marginTop: 8 }}>
          Answer the two quick questions to send your check-in.
        </p>
      ) : null}
    </section>
  );
}
