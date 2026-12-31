"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import {
  answeredCount,
  canAdvance,
  currentQuestion,
  reducer,
  startSession,
  summarise,
  type DailyChallengeState,
  type SessionQuestion,
} from "../../lib/domain/lesson-session.ts";
import type { Confidence } from "../../lib/domain/types.ts";
import type {
  CategoriseBody,
  FillBlankBody,
  OrderingBody,
  QuestionType,
  Response,
} from "../../lib/domain/question-types.ts";
import { enqueueAnswer, enqueueComplete } from "../../lib/offline/queue.ts";
import { topicImageFor } from "../../lib/content/sprint-course.ts";
import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";
import {
  ArrowLeftInlineIcon,
  BadgeCheckIcon,
  CrossIcon,
  QuestionIcon,
  TickIcon,
  WaveIcon,
} from "../ui/Icons.tsx";

/**
 * The learner DailyChallenge flow.
 *
 * Every decision about what may happen next lives in the reducer in
 * lib/domain/lesson-session.ts, which is tested without a browser. This
 * component only renders and dispatches.
 *
 * Accessibility, per 8.4 and 8.8: correct and incorrect are never signalled by
 * colour alone, every control is a real button, and the completion screen never
 * asks about job impact on the day of learning (5.10.5).
 */

interface ServedDailyChallenge {
  DailyChallengeId: string;
  isBaseline: boolean;
  questions: SessionQuestion[];
  /** Answers already recorded, so a resumed session starts at the first unanswered question. */
  answered?: Record<string, { correct: boolean; confidence: Confidence }>;
}

const CONFIDENCE_LABELS: Array<{
  value: Confidence;
  label: string;
  hint: string;
  icon: (p: { size?: number }) => React.ReactElement;
}> = [
  { value: "certain", label: "Very sure", hint: "I know this", icon: BadgeCheckIcon },
  { value: "fairly_sure", label: "A little sure", hint: "I think so", icon: WaveIcon },
  { value: "not_sure", label: "Not sure", hint: "I am guessing", icon: QuestionIcon },
];

/** One instruction line per question type, so the learner knows how to answer. */
const QUESTION_INSTRUCTIONS: Record<QuestionType, string> = {
  single_choice: "Choose ONE answer.",
  multi_choice: "Choose ALL the correct answers — more than one is correct.",
  fill_blank: "Tap to fill the blank.",
  ordering: "Tap the choices in order — 1 to 4.",
  categorise: "Tap each item, then tap its bucket.",
  fill_blank_drag: "Tap to fill the blank.",
  ordering_drag: "Tap the choices in order — 1 to 4.",
  matching: "Tap each item, then tap its bucket.",
};

export function DailyChallengeRunner({
  DailyChallenge,
  courseId,
  missionDue = false,
  hasTry = true,
  questionTopics,
  hideBackLink = false,
  mode,
}: {
  DailyChallenge: ServedDailyChallenge;
  courseId?: string;
  missionDue?: boolean;
  /** False when the course has no TRY activity (LevelUp Sprint): no TRY step after the questions. */
  hasTry?: boolean;
  /**
   * LevelUp Sprint: question id → topic screen name. When given, each topic's
   * picture and explanation is shown before that topic's first question.
   */
  questionTopics?: Record<string, string>;
  /**
   * True when a parent page already renders the "Back to lessons" link (the
   * lesson page wraps the runner), so the runner does not repeat it.
   */
  hideBackLink?: boolean;
  /** LevelUp Forward or Rewind mode: picks the landing-card hue for the question cards. */
  mode?: "forward" | "rewind";
}) {
  const [state, dispatch] = useReducer(reducer, DailyChallenge, (b) =>
    startSession({
      DailyChallengeId: b.DailyChallengeId,
      isBaseline: b.isBaseline,
      questions: b.questions,
      // A resume skips questions answered before the learner navigated away, and
      // returns them to the exact point they left off (AC-52).
      alreadyAnswered: b.answered,
    }),
  );
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  // LevelUp Sprint: topics whose picture-and-explanation screen has been shown
  // in this session, so each topic screen appears before that topic's first
  // question and not again for the rest of its questions.
  const [shownTopics, setShownTopics] = useState<Record<string, true>>({});
  // Set once the DailyChallenge is reported as complete, so a re-render cannot repost.
  const completionPosted = useRef(false);
  // Guards against a double tap on the confidence buttons, which would send
  // the same answer twice: the second reply is "already answered" and, without
  // this, skipped the feedback the learner was waiting for.
  const inFlight = useRef<string | null>(null);
  // Set in an effect rather than in render, because reading the clock is a
  // side effect and React may render more than once.
  const startedAt = useRef<number>(0);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  const q = currentQuestion(state);
  const total = state.questions.length;
  const done = answeredCount(state);

  // Landing-card hue for the question cards. Sprint question flows (they carry
  // topic screens) use the Sprint hue, matching their topic screens; lessons
  // use the hue of their course mode's badge.
  const { hue } = USE_CASE_ART[
    questionTopics
      ? "LevelUp Sprint"
      : mode === "rewind"
        ? "LevelUp Rewind"
        : "LevelUp Forward"
  ];
  const artStyle = { "--tile-hue": String(hue) } as unknown as CSSProperties;

  // LevelUp Sprint: show the topic's picture and explanation before the first
  // question of that topic, so no question is asked before its learning
  // content. Absent (no topic screens) for courses without one.
  const qTopicName = q && questionTopics ? questionTopics[q.id] : undefined;
  const qTopicScreen = qTopicName ? topicImageFor(qTopicName) : null;
  const showTopicScreen =
    state.phase !== "complete" &&
    qTopicName !== undefined &&
    qTopicScreen !== null &&
    !shownTopics[qTopicName];

  // Per-type interaction data for the question screen.
  const fillBlankBody = q && q.questionType === "fill_blank" ? (q.body as FillBlankBody) : null;
  const orderingBody = q && q.questionType === "ordering" ? (q.body as OrderingBody) : null;
  const categoriseBody = q && q.questionType === "categorise" ? (q.body as CategoriseBody) : null;
  // For fill in the blank, the Continue control only appears once every blank is filled.
  const blanksComplete =
    fillBlankBody !== null
      ? fillBlankBody.accepted.every((_, index) => (state.values[index] ?? "") !== "")
      : false;
  // Tap-to-fill word bank: the supplied choices, else the primary accepted
  // answer per blank. The prompt is split on its {{n}} placeholders so the
  // blanks render inline.
  const fillChips =
    fillBlankBody !== null
      ? (fillBlankBody.choices ??
          fillBlankBody.accepted.map((options) => options[0] ?? "").filter(Boolean))
      : [];
  const fillParts =
    fillBlankBody !== null ? fillBlankBody.prompt.split(/\{\{\d+\}\}/) : [];

  /**
   * Send one answer. Called from an event handler, never from an effect, so the
   * component never sets state synchronously during render or on mount.
   */
  const submit = useCallback(async (next: DailyChallengeState) => {
    const question = next.questions[next.index];
    if (!question || next.confidence === null) {
      return;
    }
    if (inFlight.current === question.id) return;
    inFlight.current = question.id;
    let response: Response;
    if (question.questionType === "multi_choice") {
      response = { indices: next.selectedIndices };
    } else if (question.questionType === "fill_blank") {
      const body = question.body as FillBlankBody;
      // Pad missing blanks with empty strings so grading never sees a
      // shorter array than the question has blanks.
      const given = next.values.slice(0, body.accepted.length);
      while (given.length < body.accepted.length) given.push("");
      response = { values: given };
    } else if (question.questionType === "ordering") {
      const body = question.body as OrderingBody;
      // Until the learner rearranges anything the order is the identity.
      response = { order: next.order.length > 0 ? next.order : body.items.map((_, i) => i) };
    } else if (question.questionType === "categorise") {
      response = { bucketByItem: next.bucketByItem };
    } else {
      response = { index: next.selectedIndex ?? -1 };
    }

    const payload = {
      DailyChallengeId: next.DailyChallengeId,
      questionId: question.id,
      response,
      confidence: next.confidence,
      cardShown: question.teachFirst && question.cardId !== null,
    };
    const saveOffline = () => {
      enqueueAnswer(payload);
      dispatch({ type: "answer_saved_offline" });
    };
    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        saveOffline();
        return;
      }
      const res = await fetch("/api/daily-challenge/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        dispatch({
          type: "grade_failed",
          message:
            res.status === 401
              ? "Your session has expired. Please sign in again."
              : "We could not save that answer. Check your connection and try again.",
        });
        return;
      }

      const data = (await res.json()) as {
        correct?: boolean;
        correctServedIndex?: number;
        correctServedIndices?: number[];
        correctText?: string;
        explanation?: string;
        teachback?: string | null;
        status?: string;
      };

      if (data.status === "already_answered") {
        // Resuming a DailyChallenge: this item was answered before, so move on rather
        // than waiting for feedback that will never arrive. The action carries
        // the question id so a late duplicate reply cannot advance the DailyChallenge
        // past a question the learner is looking at.
        dispatch({ type: "skip_answered", questionId: question.id });
        return;
      }

      dispatch({
        type: "grade_succeeded",
        feedback: {
          correct: Boolean(data.correct),
          correctServedIndex: data.correctServedIndex ?? 0,
          correctServedIndices: data.correctServedIndices ?? [],
          correctText: data.correctText ?? "",
          explanation: data.explanation ?? "",
          teachback: data.teachback ?? null,
        },
      });
    } catch {
      // No connection: keep the answer on the phone and send it when online.
      saveOffline();
    } finally {
      inFlight.current = null;
    }
  }, []);

  /** Choosing confidence both records it and sends the answer. */
  function chooseConfidence(value: Confidence) {
    const action = { type: "set_confidence", confidence: value } as const;
    const next = reducer(state, action);
    dispatch(action);
    void submit(next);
  }

  /** Advancing records the elapsed time and closes the DailyChallenge server side. */
  function handleAdvance() {
    if (state.index + 1 >= total) {
      const elapsed = Date.now() - startedAt.current;
      setElapsedMs(elapsed);
      if (!completionPosted.current) {
        completionPosted.current = true;
        const complete = { DailyChallengeId: state.DailyChallengeId, durationMs: elapsed };
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          enqueueComplete(complete);
        } else {
          void fetch("/api/daily-challenge/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(complete),
          })
            .then((res) => {
              if (!res.ok) enqueueComplete(complete);
            })
            .catch(() => {
              // Keep it queued, so it uploads when the connection returns.
              enqueueComplete(complete);
            });
        }
      }
    }
    dispatch({ type: "advance" });
  }

  // LevelUp Sprint: the picture and explanation for a topic appear before that
  // topic's first question — and the next topic's screen appears once the
  // previous topic's questions are done — so the lesson reads: topic screen →
  // its questions → next topic screen → its questions. Continue reveals the
  // questions.
  if (showTopicScreen && qTopicName && qTopicScreen) {
    const topicNames = questionTopics
      ? [
          ...new Set(
            state.questions
              .map((question) => questionTopics[question.id])
              .filter((name): name is string => Boolean(name)),
          ),
        ]
      : [];
    const topicNumber = topicNames.indexOf(qTopicName) + 1;
    return (
      <main className="shell">
        {hideBackLink ? null : (
          <Link
            className="course-back"
            href={courseId ? `/courses/${courseId}/lessons` : "/home"}
          >
            <ArrowLeftInlineIcon size={15} /> Back to lessons
          </Link>
        )}
        <section className="card welcome-card has-art" style={artStyle}>
          <p className="eyebrow">
            Topic{topicNumber > 0 ? ` ${topicNumber} of ${topicNames.length}` : ""}
          </p>
          <h1 className="welcome-title">{qTopicName}</h1>
          <Image
            className="topic-image"
            src={qTopicScreen.src}
            alt={qTopicScreen.alt}
            width={1376}
            height={768}
            sizes="(max-width: 699px) 92vw, 428px"
          />
          <ul className="topic-explain">
            {qTopicScreen.explanation.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <button
            type="button"
            className="btn-gradient"
            onClick={() => setShownTopics((prev) => ({ ...prev, [qTopicName]: true }))}
          >
            Continue
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      {hideBackLink ? null : (
        <Link
          className="course-back"
          href={courseId ? `/courses/${courseId}/lessons` : "/home"}
        >
          <ArrowLeftInlineIcon size={15} /> Back to lessons
        </Link>
      )}
      <header className="lesson-head">
        <p className="eyebrow">
          {state.isBaseline ? "Starting check" : q?.isRepeat ? "Quick Refresh" : "Today's Learning"}
          {` \u00b7 ${Math.min(done + 1, total)} of ${total}`}
        </p>
        <div className="seg-track" aria-hidden="true">
          {state.questions.map((question, i) => (
            <span
              key={question.id}
              className={
                state.answers[question.id]
                  ? "seg is-past"
                  : i === state.index
                    ? "seg is-now"
                    : "seg"
              }
            />
          ))}
        </div>
        <p className="muted" aria-live="polite">
          Each correct response can get you upto 10 points.
        </p>
      </header>

      {state.phase === "card" && q ? (
        <section className="card welcome-card has-art" style={artStyle}>
          {q.cardType === "video" ? (
            <>
              <p className="eyebrow">Before you answer</p>
              <h2>{q.stem}</h2>
              <p className="muted">Watch the video, then answer the question that follows.</p>
              <video
                controls
                className="video-player"
                poster={q.posterUrl ?? "/videos/opening_ver2.jpg"}
                onEnded={() => {
                  if (q.cardId) {
                    dispatch({ type: "mark_video_complete", cardId: q.cardId });
                    dispatch({ type: "dismiss_card" });
                  }
                }}
              >
                <source
                  src={q.videoUrl ?? "/videos/opening_ver2.mp4"}
                  type="video/mp4"
                />
                Your browser does not support the video tag.
              </video>
            </>
          ) : (
            <>
              <p className="eyebrow">Before you answer</p>
              <h2>{q.stem}</h2>
              <p className="muted">
                Read this, then answer the question that follows.
              </p>
              <button
                type="button"
                className="btn-gradient"
                onClick={() => dispatch({ type: "dismiss_card" })}
              >
                I have read it
              </button>
            </>
          )}
        </section>
      ) : null}

      {(state.phase === "question" || state.phase === "confidence") && q ? (
        <section className="card welcome-card has-art" style={artStyle}>
          {q.questionType === "single_choice" ? (
            <p className="qtype-pill">One answer</p>
          ) : q.questionType === "multi_choice" ? (
            <p className="qtype-pill is-multi">Multiple answers</p>
          ) : null}
          <h2 style={{ fontSize: "var(--text-xl)", marginBottom: 16 }}>
            {q.stem}
          </h2>
          <p className="muted" style={{ marginBottom: 12 }}>
            {QUESTION_INSTRUCTIONS[q.questionType]}
          </p>
          {q.questionType === "single_choice" ? (
            <div role="group" aria-label="Choose one answer">
              {q.options.map((option, index) => {
                const chosen = state.selectedIndex === index;
                return (
                  <button
                    key={option}
                    type="button"
                    className={chosen ? "opt-card is-chosen" : "opt-card"}
                    onClick={() => dispatch({ type: "select_option", index })}
                    disabled={state.phase === "confidence"}
                    aria-pressed={chosen}
                  >
                    <span className="opt-letter" aria-hidden="true">
                      {String.fromCharCode(65 + index)}
                    </span>
                    <span className="opt-text">{option}</span>
                    <span
                      className={chosen ? "opt-mark opt-radio is-on" : "opt-mark opt-radio"}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          ) : null}
          {q.questionType === "multi_choice" ? (
            <div role="group" aria-label="Choose all correct answers">
              {q.options.map((option, index) => {
                const chosen = state.selectedIndices.includes(index);
                return (
                  <button
                    key={option}
                    type="button"
                    className={chosen ? "opt-card is-chosen" : "opt-card"}
                    onClick={() => dispatch({ type: "toggle_option", index })}
                    disabled={state.phase === "confidence"}
                    aria-pressed={chosen}
                  >
                    <span className="opt-letter" aria-hidden="true">
                      {String.fromCharCode(65 + index)}
                    </span>
                    <span className="opt-text">{option}</span>
                    <span
                      className={chosen ? "opt-mark opt-box is-on" : "opt-mark opt-box"}
                      aria-hidden="true"
                    >
                      {chosen ? <TickIcon size={14} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
          {q.questionType === "fill_blank" && fillBlankBody ? (
            <>
              <p className="fill-prompt" aria-live="polite">
                {fillParts.map((part, i) => (
                  <span key={i}>
                    {part}
                    {i < fillBlankBody.accepted.length ? (
                      <span className="blank-slot">
                        {(state.values[i] ?? "").trim() || "____"}
                      </span>
                    ) : null}
                  </span>
                ))}
              </p>
              <div className="word-bank" role="group" aria-label="Word choices">
                {fillChips.map((chip) => {
                  const blankCount = fillBlankBody.accepted.length;
                  const usedAt = Array.from({ length: blankCount }, (_, i) => i).find(
                    (i) => (state.values[i] ?? "") === chip,
                  );
                  const used = usedAt !== undefined;
                  return (
                    <button
                      key={chip}
                      type="button"
                      className={used ? "word-chip is-used" : "word-chip"}
                      aria-pressed={used}
                      disabled={state.phase === "confidence"}
                      onClick={() => {
                        if (usedAt !== undefined) {
                          dispatch({ type: "set_value", blankIndex: usedAt, value: "" });
                          return;
                        }
                        const emptyAt = Array.from({ length: blankCount }, (_, i) => i).find(
                          (i) => !(state.values[i] ?? "").trim(),
                        );
                        dispatch({
                          type: "set_value",
                          blankIndex: emptyAt ?? blankCount - 1,
                          value: chip,
                        });
                      }}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
          {q.questionType === "ordering" && orderingBody ? (
            <>
              <div className="order-list" role="group" aria-label="Rank the choices in order">
                {orderingBody.items.map((item, itemIndex) => {
                  const rank = state.order.indexOf(itemIndex);
                  const ranked = rank !== -1;
                  return (
                    <button
                      key={item}
                      type="button"
                      className={ranked ? "order-row is-ranked" : "order-row"}
                      aria-pressed={ranked}
                      aria-label={
                        ranked
                          ? `${item} — ranked ${rank + 1}. Tap to remove.`
                          : `${item} — tap to rank next.`
                      }
                      disabled={state.phase === "confidence"}
                      onClick={() => dispatch({ type: "toggle_rank", itemIndex })}
                    >
                      <span className="order-pos" aria-hidden="true">
                        {ranked ? rank + 1 : ""}
                      </span>
                      <span className="order-text">{item}</span>
                    </button>
                  );
                })}
              </div>
              <p className="muted" style={{ marginBottom: 12 }}>
                {state.order.length < orderingBody.items.length
                  ? "Tap the choices in order: first, second, third, fourth. Tap a ranked choice again to undo."
                  : "Tap a ranked choice again to change the order."}
              </p>
            </>
          ) : null}
          {q.questionType === "categorise" && categoriseBody ? (
            <div role="group" aria-label="Buckets">
              {categoriseBody.items.map((item, itemIndex) => (
                <div key={item}>
                  <span>{item}</span>
                  {categoriseBody.buckets.map((bucket, bucketIndex) => {
                    const chosen = state.bucketByItem[itemIndex] === bucketIndex;
                    return (
                      <button
                        key={bucket}
                        type="button"
                        className={chosen ? "opt-card is-chosen" : "opt-card"}
                        onClick={() => dispatch({ type: "assign_bucket", itemIndex, bucketIndex })}
                        aria-pressed={chosen}
                      >
                        {bucket}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : null}
          {/* Continue stays inert until the learner has actually chosen something:
              at least one option for multiple choice, every blank filled, every
              choice ranked in order, every item bucketed. */}
          {state.phase === "question" && q.questionType !== "single_choice" ? (
            <button
              type="button"
              className="btn-gradient"
              onClick={() => dispatch({ type: "confirm_selection" })}
              disabled={
                (q.questionType === "multi_choice" && state.selectedIndices.length === 0) ||
                (q.questionType === "fill_blank" && !blanksComplete) ||
                (q.questionType === "ordering" &&
                  orderingBody !== null &&
                  state.order.length < orderingBody.items.length) ||
                (q.questionType === "categorise" &&
                  categoriseBody !== null &&
                  state.bucketByItem
                    ? Object.keys(state.bucketByItem).length < categoriseBody.items.length
                    : q.questionType === "categorise")
              }
            >
              {q.questionType === "multi_choice" && state.selectedIndices.length > 0
                ? `Continue · ${state.selectedIndices.length} selected`
                : "Continue"}
            </button>
          ) : null}
        </section>
      ) : null}

      {state.phase === "confidence" ? (
        <section className="card welcome-card has-art" style={artStyle}>
          <h2 style={{ fontSize: "var(--text-xl)" }}>How sure are you?</h2>
          <div className="conf-grid" role="group" aria-label="How sure are you?">
            {CONFIDENCE_LABELS.map((c) => {
              const Icon = c.icon;
              return (
                <button
                  key={c.value}
                  type="button"
                  className={`conf-card conf-${c.value}`}
                  onClick={() => chooseConfidence(c.value)}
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
        </section>
      ) : null}

      {state.phase === "submitting" ? (
        <section className="card welcome-card has-art" aria-busy="true" style={artStyle}>
          <p className="muted">Saving your answer…</p>
        </section>
      ) : null}

      {state.phase === "error" ? (
        <section className="card welcome-card has-art card-error" role="alert" style={artStyle}>
          <p>
            <span className="cross" aria-hidden="true">
              ✕
            </span>{" "}
            {state.error}
          </p>
          <button
            type="button"
            className="btn-gradient"
            onClick={() => dispatch({ type: "retry" })}
          >
            Try again
          </button>
        </section>
      ) : null}

      {state.phase === "feedback" && state.feedback && q ? (
        <section
          className={
            state.feedback.correct
              ? "card welcome-card has-art feedback-card is-correct"
              : "card welcome-card has-art feedback-card is-wrong"
          }
          style={artStyle}
        >
          <div className="verdict">
            <span
              className={
                state.feedback.correct
                  ? "verdict-icon verdict-right"
                  : "verdict-icon verdict-wrong"
              }
              aria-hidden="true"
            >
              {state.feedback.correct ? <TickIcon size={18} /> : <CrossIcon size={18} />}
            </span>
            <strong>{state.feedback.correct ? "Correct" : "Incorrect"}</strong>
          </div>
          {!state.feedback.correct ? (
            <div className="answer-reveal">
              <span className="muted">
                {q.questionType === "multi_choice"
                  ? "The correct answers were"
                  : "The correct answer was"}
              </span>
              <br />
              <strong>
                {/* Only the exact wording the learner saw, never the full option
                    list and never the canonical position. */}
                {q.questionType === "multi_choice" &&
                state.feedback.correctServedIndices &&
                state.feedback.correctServedIndices.length > 0
                  ? state.feedback.correctServedIndices
                      .map(
                        (i) => `${String.fromCharCode(65 + i)}. ${q.options[i] ?? ""}`,
                      )
                      .join("  ·  ")
                  : state.feedback.correctText ||
                    q.options[state.feedback.correctServedIndex] ||
                    ""}
              </strong>
            </div>
          ) : null}
          <p>{state.feedback.explanation}</p>
          <button
            type="button"
            className="btn-gradient"
            onClick={handleAdvance}
            disabled={!canAdvance(state)}
          >
            {state.index + 1 >= total ? "Finish" : "Next question"}
          </button>
        </section>
      ) : null}

      {state.phase === "offline_saved" ? (
        <section className="card welcome-card has-art" role="status" style={artStyle}>
          <div className="verdict">
            <span className="verdict-icon verdict-right" aria-hidden="true">
              <TickIcon size={18} />
            </span>
            <strong>Saved on your phone</strong>
          </div>
          <p>
            Your answer is saved. It will be sent when you have internet again.
          </p>
          <button
            type="button"
            className="btn-gradient"
            onClick={handleAdvance}
            disabled={!canAdvance(state)}
          >
            {state.index + 1 >= total ? "Finish" : "Next question"}
          </button>
        </section>
      ) : null}

      {state.phase === "complete" ? (
        <DailyChallengeComplete
          state={state}
          elapsedMs={elapsedMs ?? 0}
          courseId={courseId}
          missionDue={missionDue}
          hasTry={hasTry}
          hue={hue}
        />
      ) : null}
    </main>
  );
}

function DailyChallengeComplete({
  state,
  elapsedMs,
  courseId,
  missionDue,
  hasTry = true,
  hue,
}: {
  state: DailyChallengeState;
  elapsedMs: number;
  courseId?: string;
  missionDue?: boolean;
  hasTry?: boolean;
  /** Landing-card hue shared with the runner's question cards. */
  hue: number;
}) {
  const s = summarise(state);
  const seconds = Math.max(1, Math.round(elapsedMs / 1000));
  // Return to the course this DailyChallenge belonged to, not the default tab.
  const course =
    courseId ??
    (typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("course")
      : null);
  // The learner came from the lesson, so the way back is the lessons list, not
  // the course hub. The TRY is the required next step after the day's
  // questions (owner review, Dec 2026): it unlocks the next topic.
  const lessonsHref = course ? `/courses/${course}/lessons` : "/home";
  const tryHref = course ? `/courses/${course}/try` : "/home";
  const missionHref = course ? `/missions?course=${course}` : "/missions";

  return (
    <section
      className="card welcome-card has-art"
      style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
    >
      <p className="eyebrow">DailyChallenge complete</p>
      {state.offline ? (
        <p>
          Your answers are saved on this phone. We will send them when you have
          internet. Your score will update then.
        </p>
      ) : (
        <>
          <div className="stat-row" style={{ margin: "10px 0 14px" }}>
            <div className="stat">
              <span className="stat-value">{s.correct}</span>
              <span className="stat-label">Correct</span>
            </div>
            <div className="stat">
              <span className="stat-value">{s.total - s.correct}</span>
              <span className="stat-label">To practise</span>
            </div>
            <div className="stat stat-earned">
              <span className="stat-value">{s.correct * 10}</span>
              <span className="stat-label">Points</span>
            </div>
          </div>
          <p className="muted">
            That took {Math.floor(seconds / 60)}m {seconds % 60}s.
          </p>
        </>
      )}
      {missionDue ? (
        <a className="btn-gradient" href={missionHref}>
          Go to your mission
        </a>
      ) : (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {hasTry ? (
            <a className="btn-gradient" href={tryHref}>
              Continue to the TRY
            </a>
          ) : null}
          <a
            className={hasTry ? "btn btn-secondary" : "btn-gradient"}
            href={lessonsHref}
          >
            Back to lessons
          </a>
        </div>
      )}
    </section>
  );
}
