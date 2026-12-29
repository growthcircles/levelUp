"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CourseVideo } from "./CourseVideo.tsx";
import { LessonView } from "./LessonView.tsx";
import { getLessonIntro, getLessonOverview } from "../../lib/domain/course-mode.ts";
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
  /** A real day's question round has been completed. */
  questionsDone?: boolean;
  /** This topic has a TRY activity that must be done to complete the topic. */
  tryRequired?: boolean;
  /** The topic's TRY activity has been submitted. */
  tryDone?: boolean;
}

interface LessonIntroProps {
  courseId: string;
  lesson: LessonSummary;
  /** The lesson's ordinal within the course, shown as "Lesson 1 — …". */
  lessonNumber?: number;
  /** Id of the first topic to land on after continuing from the lesson intro. */
  firstTopicId?: string | null;
  questions: SessionQuestion[];
  DailyChallengeId: string;
  isBaseline: boolean;
  answered?: Record<string, { correct: boolean; confidence: Confidence }>;
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: CourseMode;
  /** The lesson's topics, listed like the course intro lists its lessons. */
  topics?: TopicRow[];
  /** Per-topic video slot for the first topic (real clip, placeholder or pending). */
  topicVideo?: { kind: "file"; src: string; poster: string } | { kind: "pending" } | null;
}

/**
 * The lesson intro: a welcome card that mirrors the course intro page —
 * lesson title, description, how the lesson works, its topics with status,
 * then the topic video and the gated button into the questions.
 */
export function LessonIntro({
  courseId,
  lesson,
  lessonNumber,
  firstTopicId,
  questions,
  DailyChallengeId,
  isBaseline,
  answered,
  mode,
  topics = [],
  topicVideo,
}: LessonIntroProps) {
  const lessonMode: CourseMode = mode ?? "forward";
  const isRewind = lessonMode === "rewind";

  // Compute the first topic (either provided or simply the first in the list).
  const firstTopic = topics.find((t) => t.id === firstTopicId) ?? topics[0];
  const topicIntro = firstTopic ? getLessonIntro(firstTopic.name, lessonMode) : undefined;

  // The first topic not yet complete. When its questions are done but its TRY
  // is not, the TRY is the required next step before the next topic opens
  // (owner review, Dec 2026).
  const nextTopic = topics.find((t) => !t.completed);
  const tryTopic =
    nextTopic && nextTopic.questionsDone && nextTopic.tryRequired && !nextTopic.tryDone
      ? nextTopic
      : null;

  // State machine for the three stages:
  //   "lesson"    - lesson landing page (intro + contents + Continue)
  //   "topic"     - first topic landing page (paragraph + video + Continue)
  //   "questions" - the question-answering view
  const [stage, setStage] = useState<"lesson" | "topic" | "questions">("lesson");

  // Video-gate state for the topic stage.
  const [videoWatched, setVideoWatched] = useState(false);
  const topicVideoKey = `levelup.topic.first.${courseId}.${lesson.id}`;

  // Restore video-watched status from a prior visit, if any.
  useEffect(() => {
    try {
      const watched = window.localStorage.getItem(topicVideoKey) === "1";
      if (watched) setVideoWatched(true);
    } catch {}
  }, [topicVideoKey]);

  // Mark the video as watched when the <CourseVideo> onEnded fires.
  const handleVideoEnd = () => {
    setVideoWatched(true);
    try {
      window.localStorage.setItem(topicVideoKey, "1");
    } catch {}
  };

  if (stage === "lesson") {
    return (
      <section className="card welcome-card">
        <h1 className="welcome-title">
          {lessonNumber ? `Lesson ${lessonNumber} — ${lesson.name}` : lesson.name}
        </h1>
        <p className="lede">
          {getLessonOverview(lesson.name) ??
            (isRewind
              ? "You've already covered this material in training. Work through the topics below to refresh it."
              : "This lesson runs over a week. Work through its topics below — one at a time, in order.")}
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
              // Sequential unlock (owner review, Dec 2026): a topic opens only
              // once every earlier topic is complete, and a topic is only
              // complete once its questions AND its TRY are done — so the TRY
              // cannot be skipped on the way to the next topic. In rewind mode
              // everything is reachable.
              const isOpen =
                isRewind || topics.slice(0, index).every((t) => t.completed);
              const needsTry =
                isOpen &&
                !topic.completed &&
                Boolean(topic.questionsDone) &&
                Boolean(topic.tryRequired) &&
                !topic.tryDone;
              const cls = topic.completed
                ? "lesson-row is-done"
                : isOpen
                  ? "lesson-row is-current"
                  : "lesson-row is-locked";
              const status = topic.completed
                ? "Completed"
                : !isOpen
                  ? "Locked"
                  : needsTry
                    ? "TRY required"
                    : "Up next";
              return (
                <li key={topic.id} className={cls}>
                  <span className="lesson-index" aria-hidden={true}>
                    {topic.completed ? <TickIcon size={17} /> : index + 1}
                  </span>
                  <span className="lesson-body">
                    <span className="lesson-name">{topic.name}</span>
                    <span className="lesson-meta">
                      {topic.total > 0
                        ? `${Math.round((topic.answered / topic.total) * 100)}% completed`
                        : "Content coming soon"}
                    </span>
                  </span>
                  <span
                    className={
                      topic.completed || isOpen
                        ? "lesson-status"
                        : "lesson-status is-pending"
                    }>{status}</span>
                </li>
              );
            })}
          </ol>
        ) : null}

        {tryTopic ? (
          <Link
            href={`/courses/${courseId}/try`}
            className="btn-gradient"
            style={{ marginBottom: 10 }}
          >
            Start the TRY
          </Link>
        ) : null}

        <button
          type="button"
          className="btn-gradient"
          onClick={() => setStage("topic")}
        >
          Continue
        </button>
      </section>
    );
  }

  if (stage === "topic") {
    return (
      <section className="card welcome-card">
        <h1 className="welcome-title">{firstTopic?.name ?? lesson.name}</h1>
        <p className="lede">{topicIntro ?? ""}</p>

        {!isRewind && (
          <CourseVideo
            title={firstTopic?.name ?? lesson.name}
            onEnded={handleVideoEnd}
            source={topicVideo ?? undefined}
          />
        )}
        {!isRewind && !videoWatched ? (
          <p className="muted">Watch the video, then continue — or continue now.</p>
        ) : null}
        <button
          type="button"
          className="btn-gradient"
          onClick={() => setStage("questions")}
        >
          {isRewind ? "Start questions" : "Continue"}
        </button>
      </section>
    );
  }

  // stage === "questions"
  return (
    <LessonView
      courseId={courseId}
      lesson={lesson}
      questions={questions}
      DailyChallengeId={DailyChallengeId}
      isBaseline={isBaseline}
      answered={answered}
    />
  );
}
