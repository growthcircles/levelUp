"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export interface ScenarioCardScenario {
  id: string;
  prompt: string;
  options: string[];
}

export interface ScenarioCardAnswer {
  choiceIndex: number;
  correct: boolean;
  correctIndex: number;
  feedback: string;
  pointsAwarded: number;
}

/**
 * One bonus scenario card: pick the best action, get instant feedback, and
 * earn the scenario bonus if the first pick is right. The answer is graded on
 * the server; this component only renders and sends the choice.
 */
export function ScenarioCard({
  programmeId,
  slot,
  scenario,
  answered,
  nextSlotLabel,
  points,
}: {
  programmeId: string;
  slot: 0 | 1;
  scenario: ScenarioCardScenario;
  answered: ScenarioCardAnswer | null;
  /** "Friday 1 January" — when the next card for this course opens. */
  nextSlotLabel: string;
  /** Bonus points for a first-try correct answer. */
  points: number;
}) {
  const router = useRouter();
  const [result, setResult] = useState<ScenarioCardAnswer | null>(answered);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(choiceIndex: number) {
    if (busy || result) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/scenarios/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programmeId,
          slot,
          scenarioKey: scenario.id,
          choiceIndex,
        }),
      });
      const data = (await res.json()) as Partial<ScenarioCardAnswer> & {
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not save your answer. Try again.");
        return;
      }
      setResult({
        choiceIndex: data.choiceIndex ?? choiceIndex,
        correct: Boolean(data.correct),
        correctIndex: data.correctIndex ?? 0,
        feedback: data.feedback ?? "",
        pointsAwarded: data.pointsAwarded ?? 0,
      });
      router.refresh();
    } catch {
      setError("No connection. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p style={{ fontWeight: 700, marginBottom: 10 }}>{scenario.prompt}</p>
      <div role="group" aria-label="Choose the best action">
        {scenario.options.map((option, index) => {
          const isChosen = result ? result.choiceIndex === index : false;
          const isCorrect = result ? result.correctIndex === index : false;
          return (
            <button
              key={option}
              type="button"
              className={isChosen || isCorrect ? "opt-card is-chosen" : "opt-card"}
              aria-pressed={isChosen}
              disabled={Boolean(result) || busy}
              onClick={() => void answer(index)}
            >
              <span className="opt-letter" aria-hidden="true">
                {String.fromCharCode(65 + index)}
              </span>
              <span className="opt-text">{option}</span>
              {result && isCorrect ? (
                <span className="lesson-status">Correct</span>
              ) : result && isChosen ? (
                <span className="lesson-status is-pending">Your pick</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {result ? (
        <p role="status" className="muted" style={{ marginBottom: 8 }}>
          <strong>
            {result.correct
              ? `Correct — +${result.pointsAwarded} pts`
              : "Not quite — no bonus this time."}
          </strong>{" "}
          {result.feedback}
        </p>
      ) : null}

      {error ? (
        <p className="card-error" role="alert" style={{ padding: 10 }}>
          {error}
        </p>
      ) : null}

      <p className="muted" style={{ marginBottom: 0 }}>
        {result
          ? `Next scenario: ${nextSlotLabel}.`
          : `Get it right first time to earn +${points} pts.`}
      </p>
    </>
  );
}
