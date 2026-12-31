"use client";

import { useState } from "react";

import type { Scenario } from "../../lib/content/onboard-course.ts";

/**
 * The week's quick scenario checks: choose the best action and get instant
 * feedback. Formative only — nothing is scored or saved; picking a wrong
 * answer simply invites another try.
 */
export function ScenarioChecks({ scenarios }: { scenarios: Scenario[] }) {
  const [chosen, setChosen] = useState<Record<number, number>>({});

  return (
    <>
      {scenarios.map((scenario, index) => {
        const pick = chosen[index];
        const answered = pick !== undefined;
        const right = pick === scenario.correct;
        return (
          <section
            key={scenario.prompt}
            className="onboard-tile"
          >
            <p className="onboard-tile-pill">
              QUICK SCENARIO{scenarios.length > 1 ? ` ${index + 1} OF ${scenarios.length}` : ""}
            </p>
            <h2>{scenario.prompt}</h2>
            <div role="group" aria-label="Choose the best answer">
              {scenario.options.map((option, optionIndex) => {
                const isPicked = pick === optionIndex;
                return (
                  <button
                    key={option}
                    type="button"
                    className={isPicked ? "onboard-opt is-chosen" : "onboard-opt"}
                    aria-pressed={isPicked}
                    onClick={() =>
                      setChosen((prev) => ({ ...prev, [index]: optionIndex }))
                    }
                  >
                    <span className="opt-text">{option}</span>
                  </button>
                );
              })}
            </div>
            {answered ? (
              right ? (
                <p role="status" className="onboard-feedback">
                  That is right. {scenario.feedback}
                </p>
              ) : (
                <p role="status" style={{ marginTop: 10 }} className="muted">
                  Not quite — have another look and try again.
                </p>
              )
            ) : null}
          </section>
        );
      })}
    </>
  );
}
