"use client";

import { useEffect, useState } from "react";

import { CourseVideo } from "./CourseVideo.tsx";
import { LessonView } from "./LessonView.tsx";
import { getLessonIntro } from "../../lib/domain/course-mode.ts";
import type { CourseMode } from "../../lib/domain/course-mode.ts";
import type { LessonSummary } from "../../lib/services/learner-lessons.ts";
import type { SessionQuestion } from "../../lib/domain/lesson-session.ts";
import type { Confidence } from "../../lib/domain/types.ts";
import { TickIcon } from "../ui/Icons.tsx";

/** One topic inside the lesson, as rendered on the lesson intro card. */
interface TopicRow {
  id: string;
  name: string;
  total: number;
  answered: number;
  completed: boolean;
}

interface LessonIntroProps {
  courseId: string;
  lesson: LessonSummary;
  questions: SessionQuestion[];
  DailyChallengeId: string;
  isBaseline: boolean;
  answered?: Record<string, { correct: boolean; confidence: Confidence }>;
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: CourseMode;
  /** The lesson's topics, listed like the course intro lists its lessons. */
  topics?: TopicRow[];
}

/**
 * The lesson intro: a welcome card that mirrors the course intro page —
 * lesson title, description, how the lesson works, its topics with status,
 * then the topic video and the gated button into the questions.
 */
export function LessonIntro({ courseId, lesson, questions, DailyChallengeId, isBaseline, answered, mode, topics = [] }: LessonIntroProps) {
  const [videoEnded, setVideoEnded] = useState(false);
  const [showQuestions, setShowQuestions] = useState(false);
  // The topic-video gate only enforces on the FIRST visit: remembering the
  // completion per lesson (owner review, Dec 2026 — rewatch-on-back rejected).
  const videoKey = `levelup.topic.${courseId}.${lesson.id}`;
  useEffect(() => {
    try {
      if (window.localStorage.getItem(videoKey) === "1") {
        setVideoEnded(true);
      }
    } catch {
      // Storage unavailable: fall back to watching again.
    }
  }, [videoKey]);
  const lessonMode: CourseMode = mode ?? "forward";
  // Rewind courses have no videos: the intro text leads straight to the questions.
  const isRewind = lessonMode === "rewind";
  // Forward mode unlocks topics in order; the first unfinished one is "up next".
  const firstOpenIndex = topics.findIndex((t) => !t.completed);

  if (!showQuestions) {
    return (
      <section className="card welcome-card">
        <h1 className="welcome-title">{lesson.name}</h1>
        <p className="lede">
          {isRewind
            ? "You've already covered this material in training. Work through the topics below to refresh it."
            : "This lesson runs over a week. Work through its topics below — one at a time, in order."}
        </p>

        {/* The four components every lesson runs through, in plain words
            (owner-approved copy, Dec 2026). */}
        <section className="lesson-components" aria-label="How this lesson works">
          <h2>How this lesson works</h2>
          <ul>
            <li>
              <strong>Watch</strong>
              A short video for each topic. Watch it fully — everything you need
              comes from it.
            </li>
            <li>
              <strong>Learn</strong>
              Answer the day&apos;s questions based on what you watched.
            </li>
            <li>
              <strong>Try</strong>
              A practice activity to rehearse the skill before you use it for
              real. Mistakes are safe here.
            </li>
            <li>
              <strong>Show</strong>
              Apply it on the job and prove it — that is how we know the
              learning landed.
            </li>
          </ul>
        </section>

        {topics.length > 0 ? (
          <ol className="lesson-list">
            {topics.map((topic, index) => {
              const isOpen = isRewind || index === (firstOpenIndex === -1 ? topics.length - 1 : firstOpenIndex);
              const cls = topic.completed
                ? "lesson-row is-done"
                : isOpen
                  ? "lesson-row is-current"
                  : "lesson-row is-locked";
              const status = topic.completed
                ? "Completed"
                : isOpen
                  ? "Up next"
                  : "Locked";
              return (
                <li key={topic.id} className={cls}>
                  <span className="lesson-index" aria-hidden="true">
                    {topic.completed ? <TickIcon size={17} /> : index + 1}
                  </span>
                  <span className="lesson-body">
                    <span className="lesson-name">{topic.name}</span>
                    <span className="lesson-meta">
                      {topic.total > 0
                        ? `${topic.answered} of ${topic.total} questions`
                        : "Content coming soon"}
                    </span>
                  </span>
                  <span
                    className={
                      topic.completed || isOpen
                        ? "lesson-status"
                        : "lesson-status is-pending"
                    }
                  >
                    {status}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : null}

        <p className="lesson-intro">{getLessonIntro(lesson.name, lessonMode)}</p>

        {!isRewind && <CourseVideo title={lesson.name} onEnded={() => { setVideoEnded(true); try { window.localStorage.setItem(videoKey, "1"); } catch { /* gate re-arms next visit */ } }} />}
        {(videoEnded || isRewind) ? (
          <button
            type="button"
            className="btn-gradient"
            onClick={() => setShowQuestions(true)}
          >
            {isRewind ? "Start questions" : "Continue"}
          </button>
        ) : null}
      </section>
    );
  }

  return <LessonView courseId={courseId} lesson={lesson} questions={questions} DailyChallengeId={DailyChallengeId} isBaseline={isBaseline} answered={answered} />;
}