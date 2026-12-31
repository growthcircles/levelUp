"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";

import { ArrowInlineIcon, QuestionIcon, WaveIcon, BadgeCheckIcon } from "../ui/Icons.tsx";
import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";

/** One assessment question, as served from the question bank (no answer attached). */
export interface AssessmentQuestion {
  id: string;
  stem: string;
  options: string[];
}

const CONFIDENCE_OPTIONS = [
  { value: "certain", label: "Very sure", hint: "I know this", icon: BadgeCheckIcon },
  { value: "fairly_sure", label: "A little sure", hint: "I think so", icon: WaveIcon },
  { value: "not_sure", label: "Not sure", hint: "I am guessing", icon: QuestionIcon },
];

/**
 * The pre-course assessment for a course.
 *
 * It shows the questions one at a time. For each question the learner picks an
 * option, then says how sure they are. There is no correct/incorrect feedback
 * during the assessment: it measures the learner's starting point only.
 * After the last question the learner has unlocked the first lesson.
 */
export function PreCourseAssessment({
  courseId,
  mode,
  firstLessonId,
  questions,
}: {
  courseId: string;
  mode?: "forward" | "rewind";
  firstLessonId?: string | null;
  questions: AssessmentQuestion[];
}) {
  const isRewind = mode === "rewind";
  const badge = isRewind ? "LevelUp Rewind" : "LevelUp Forward";
  const { hue } = USE_CASE_ART[badge];
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [waitingForConfidence, setWaitingForConfidence] = useState(false);
  const [answers, setAnswers] = useState<
    Array<{ questionId: string; selectedIndex: number; confidence: string }>
  >([]);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);

  /** Save the assessment (graded server side), mark the course started, then finish. */
  const finishAssessment = async (
    collected: Array<{ questionId: string; selectedIndex: number; confidence: string }>,
  ) => {
    setSaving(true);
    try {
      await fetch("/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programmeId: courseId,
          phase: "pre",
          answers: collected,
        }),
      });
      const res = await fetch(`/api/courses/${courseId}/complete-pre-course`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        console.error("complete-pre-course responded", res.status);
      }
    } catch (error) {
      console.error("complete-pre-course failed", error);
    } finally {
      setSaving(false);
      setFinished(true);
    }
  };

  const advance = (confidence: string) => {
    if (selectedIndex === null) return;
    const question = questions[questionIndex];
    if (!question) return;
    const nextAnswers = [
      ...answers,
      { questionId: question.id, selectedIndex, confidence },
    ];
    setAnswers(nextAnswers);
    if (questionIndex + 1 >= questions.length) {
      void finishAssessment(nextAnswers);
      return;
    }
    setQuestionIndex(questionIndex + 1);
    setSelectedIndex(null);
    setWaitingForConfidence(false);
  };

  if (finished) {
    return (
      <main className="shell">
        <section
          className="card welcome-card has-art"
          style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
        >
          <p className="eyebrow">{isRewind ? "Refresher check" : "Pre-course assessment"}</p>
          <h1 className="welcome-title">
            {isRewind ? "Refresher check" : "Pre-course assessment"}
          </h1>
          <p className="lede">
            <strong>You have now unlocked the first lesson.</strong>
          </p>
          <p className="muted">
            {isRewind
              ? "Your refresher check is done. It does not affect points or your streak."
              : "Your starting check is done. It does not affect points or your streak."}
          </p>
          <Link
            href={firstLessonId ? `/courses/${courseId}/lessons/${firstLessonId}` : `/courses/${courseId}/lessons`}
            className="btn-gradient"
          >
            Start the first lesson
            <ArrowInlineIcon size={18} />
          </Link>
        </section>
      </main>
    );
  }

  if (questions.length === 0) {
    return (
      <main className="shell">
        <section
          className="card welcome-card has-art"
          style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
        >
          <p className="eyebrow">{isRewind ? "Refresher check" : "Pre-course assessment"}</p>
          <h1 className="welcome-title">No assessment for this course</h1>
          <p className="muted">There are no assessment questions yet.</p>
          <Link
            href={firstLessonId ? `/courses/${courseId}/lessons/${firstLessonId}` : `/courses/${courseId}/lessons`}
            className="btn-gradient"
          >
            Start the first lesson
            <ArrowInlineIcon size={18} />
          </Link>
        </section>
      </main>
    );
  }

  const question = questions[questionIndex];
  if (!question) {
    return (
      <main className="shell">
        <p className="muted">No question.</p>
      </main>
    );
  }

  return (
    <main className="shell">
      <section className="card welcome-card has-art"
                style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}>
        <p className="eyebrow">{isRewind ? "Refresher check" : "Pre-course assessment"}</p>
        <h2>{isRewind ? "Refresher check" : "Pre-course assessment"}</h2>
        <p className="muted">
          {isRewind
            ? "This is a refresher check of what you remember from your training. No scores are recorded and the results will not count towards your points, streak, or leaderboard."
            : "This is a pre-course check of your starting point. No scores are recorded and the results will not count towards your points, streak, or leaderboard."}
        </p>
        <p className="muted">
          Question {questionIndex + 1} of {questions.length}
        </p>
        <h3 style={{ fontSize: "var(--text-xl)", marginBottom: 16 }}>{question.stem}</h3>
        <div role="group" aria-label="Answers">
          {question.options.map((option, index) => {
            const chosen = selectedIndex === index;
            return (
              <button
                key={index}
                type="button"
                className={chosen ? "opt-card is-chosen" : "opt-card"}
                onClick={() => {
                  setSelectedIndex(index);
                  setWaitingForConfidence(true);
                }}
                disabled={waitingForConfidence || saving}
                aria-pressed={chosen}
              >
                <span className="opt-letter" aria-hidden="true">
                  {String.fromCharCode(65 + index)}
                </span>
                <span className="opt-text">{option}</span>
              </button>
            );
          })}
        </div>
        {waitingForConfidence ? (
          <>
            <h3>How sure are you?</h3>
            <div className="conf-grid" role="group" aria-label="How sure are you?">
              {CONFIDENCE_OPTIONS.map((c) => {
                const Icon = c.icon;
                return (
                  <button
                    key={c.value}
                    type="button"
                    className={`conf-card conf-${c.value}`}
                    onClick={() => advance(c.value)}
                    disabled={saving}
                  >
                    <span className="conf-icon">
                      <Icon size={22} />
                    </span>
                    <strong>{c.label}</strong>
                    <span className="conf-hint">{c.hint}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}
