"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";

import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";
import { ArrowInlineIcon, BadgeCheckIcon, QuestionIcon, WaveIcon } from "../ui/Icons.tsx";

/** One assessment question, as served from the question bank (no answer attached). */
interface AssessmentQuestion {
  id: string;
  stem: string;
  options: string[];
}

interface SummarySide {
  score: number;
  total: number;
  highConfidenceWrong: number;
}

interface Summary {
  baseline: SummarySide | null;
  post: SummarySide | null;
  differencePoints: number | null;
}

const CONFIDENCE_OPTIONS = [
  { value: "certain", label: "Very sure", hint: "I know this", icon: BadgeCheckIcon },
  { value: "fairly_sure", label: "A little sure", hint: "I think so", icon: WaveIcon },
  { value: "not_sure", label: "Not sure", hint: "I am guessing", icon: QuestionIcon },
];

/**
 * The post-course assessment, spec section 7.
 *
 * Same five questions as the pre-course baseline, with option order shuffled
 * (question ids and answer mapping preserved). No feedback during the
 * assessment; the summary compares baseline and post scores.
 */
export function PostCourseAssessment({
  courseId,
  questions,
  mode,
}: {
  courseId: string;
  questions: AssessmentQuestion[];
  /** LevelUp Forward or Rewind mode: picks the landing-card hue. */
  mode?: "forward" | "rewind";
}) {
  const { hue } = USE_CASE_ART[mode === "rewind" ? "LevelUp Rewind" : "LevelUp Forward"];
  const artStyle = { "--tile-hue": String(hue) } as unknown as CSSProperties;
  // Shuffle the display order once per question; selectedIndex stays canonical.
  const [orders] = useState<number[][]>(() =>
    questions.map((q) => {
      const idx = q.options.map((_, i) => i);
      for (let i = idx.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = idx[i] as number;
        idx[i] = idx[j] as number;
        idx[j] = tmp;
      }
      return idx;
    }),
  );

  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [waitingForConfidence, setWaitingForConfidence] = useState(false);
  const [answers, setAnswers] = useState<
    Array<{ questionId: string; selectedIndex: number; confidence: string }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finishAssessment = async (
    collected: Array<{ questionId: string; selectedIndex: number; confidence: string }>,
  ) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programmeId: courseId,
          phase: "post",
          answers: collected,
        }),
      });
      if (!res.ok) {
        setError("We could not save your assessment. Try again.");
        return;
      }
      const summaryRes = await fetch(`/api/assessments?course=${encodeURIComponent(courseId)}`);
      if (summaryRes.ok) {
        setSummary((await summaryRes.json()) as Summary);
      }
      setDone(true);
    } catch {
      setError("No connection. Your assessment was not saved.");
    } finally {
      setSaving(false);
    }
  };

  const advance = (confidence: string) => {
    if (selectedIndex === null) return;
    const question = questions[questionIndex];
    if (!question) return;
    const nextAnswers = [
      ...answers.filter((a) => a.questionId !== question.id),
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

  if (done) {
    const baseline = summary?.baseline ?? null;
    const post = summary?.post ?? null;
    const diff = summary?.differencePoints ?? null;
    return (
      <section className="card welcome-card has-art" style={artStyle}>
        <p className="eyebrow">Post-course assessment complete</p>
        <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 12 }}>Your results</h1>
        <div className="stat-row" style={{ margin: "10px 0 14px" }}>
          <div className="stat">
            <span className="stat-value">
              {baseline ? `${baseline.score} / ${baseline.total}` : "–"}
            </span>
            <span className="stat-label">Before</span>
          </div>
          <div className="stat">
            <span className="stat-value">
              {post ? `${post.score} / ${post.total}` : "–"}
            </span>
            <span className="stat-label">After</span>
          </div>
          <div className="stat">
            <span className="stat-value">
              {diff === null ? "–" : `${diff > 0 ? "+" : ""}${diff}`}
            </span>
            <span className="stat-label">Points change</span>
          </div>
        </div>
        <p className="muted">
          Very sure but wrong: before {baseline?.highConfidenceWrong ?? 0}, after{" "}
          {post?.highConfidenceWrong ?? 0}.
        </p>
        <p className="fine-print">
          This is a knowledge check, not a validated measure of on-the-job competence.
        </p>
        <Link className="btn-gradient" href={`/courses/${courseId}`}>
          Back to the course
          <ArrowInlineIcon size={18} />
        </Link>
      </section>
    );
  }

  if (questions.length === 0) {
    return (
      <section className="card welcome-card has-art" style={artStyle}>
        <p className="eyebrow">Post-course assessment</p>
        <h1>No assessment for this course</h1>
        <Link className="btn-gradient" href={`/courses/${courseId}`}>
          Back to the course
          <ArrowInlineIcon size={18} />
        </Link>
      </section>
    );
  }

  const question = questions[questionIndex];
  if (!question) {
    return (
      <section className="card welcome-card has-art" style={artStyle}>
        <p className="muted">No question.</p>
      </section>
    );
  }
  const order = orders[questionIndex] ?? question.options.map((_, i) => i);

  return (
    <section className="card welcome-card has-art" style={artStyle}>
      <p className="eyebrow">Post-course assessment</p>
      <h2 style={{ fontSize: "var(--text-2xl)", marginBottom: 8 }}>Post-course assessment</h2>
      <p className="muted">
        Same five questions as the start, in a new order. No scores are shown until the end.
      </p>
      <p className="muted">
        Question {questionIndex + 1} of {questions.length}
      </p>
      <h3 style={{ fontSize: "var(--text-xl)", marginBottom: 16 }}>{question.stem}</h3>
      <div role="group" aria-label="Answers">
        {order.map((canonicalIndex, displayIndex) => {
          const chosen = selectedIndex === canonicalIndex;
          return (
            <button
              key={canonicalIndex}
              type="button"
              className={chosen ? "opt-card is-chosen" : "opt-card"}
              onClick={() => {
                setSelectedIndex(canonicalIndex);
                setWaitingForConfidence(true);
              }}
              disabled={waitingForConfidence || saving}
              aria-pressed={chosen}
            >
              <span className="opt-letter" aria-hidden="true">
                {String.fromCharCode(65 + displayIndex)}
              </span>
              <span className="opt-text">{question.options[canonicalIndex]}</span>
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
      {error ? (
        <p className="card-error" role="alert" style={{ padding: 12 }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
