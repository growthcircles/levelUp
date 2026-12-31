"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import { CourseVideo } from "./CourseVideo.tsx";
import { LessonView } from "./LessonView.tsx";
import { getLessonIntro, getLessonOverview } from "../../lib/domain/course-mode.ts";
import type { CourseMode } from "../../lib/domain/course-mode.ts";
import type { LessonSummary } from "../../lib/services/learner-lessons.ts";
import type { SessionQuestion } from "../../lib/domain/lesson-session.ts";
import type { Confidence } from "../../lib/domain/types.ts";
import { TickIcon } from "../ui/Icons.tsx";
import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";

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
  /** The id of the topic's TRY activity, when one exists. */
  tryActivityId?: string | null;
  /** No content yet: kept inactive, shown as "Coming soon". */
  inactive?: boolean;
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
  /** Per-topic illustration for the first topic, on image-only courses. */
  topicImage?: { src: string; alt: string; explanation?: string[] } | null;
  /** True when this lesson's topics are image screens (no video, no TRY/SHOW). */
  imageOnly?: boolean;
  /**
   * LevelUp Sprint: question id → topic screen name. The runner shows each
   * topic's picture and explanation before that topic's questions.
   */
  questionTopics?: Record<string, string>;
  /** Demo instance: no sequential lock — every topic is open. */
  unlockAll?: boolean;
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
  topicImage,
  imageOnly = false,
  questionTopics,
  unlockAll = false,
}: LessonIntroProps) {
  const lessonMode: CourseMode = mode ?? "forward";
  const isRewind = lessonMode === "rewind";
  const badge = isRewind ? "LevelUp Rewind" : "LevelUp Forward";
  const { hue } = USE_CASE_ART[badge];

  // Compute the first topic (either provided or simply the first in the list).
  const firstTopic = topics.find((t) => t.id === firstTopicId) ?? topics[0];
  const topicIntro = firstTopic ? getLessonIntro(firstTopic.name, lessonMode) : undefined;

  // The first topic not yet complete. When its questions are done but its TRY
  // is not, the TRY is the required next step before the next topic opens
  // (owner review, Dec 2026).
  const hasTry = topics.some((t) => Boolean(t.tryRequired));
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
      <section
        className="card welcome-card has-art"
        style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
      >
        <h1 className="welcome-title">
          {lessonNumber ? `Lesson ${lessonNumber} — ${lesson.name}` : lesson.name}
        </h1>
        <p className="lede">
          {getLessonOverview(lesson.name) ??
            (isRewind
              ? "You've already covered this material in training. Work through the topics below to refresh it."
              : "This lesson runs over a week. Work through its topics below — one at a time, in order.")}
        </p>

        {/* Image-only lessons (LevelUp Sprint) have no video and no TRY/SHOW;
            Rewind lessons refresh with questions, TRY and SHOW (no Watch);
            every other lesson runs the four components. */}
        <section className="lesson-components" aria-label="How this lesson works">
          <h2>How this lesson works</h2>
          {imageOnly ? (
            <ul>
              <li>
                <strong>Study</strong>
                A picture for each topic, with a short explanation of what it
                shows.
              </li>
              <li>
                <strong>Answer</strong>
                A few quick questions to confirm what you have understood.
              </li>
            </ul>
          ) : isRewind ? (
            <ul>
              <li>
                <strong>Questions</strong>
                Answer the questions for each topic to refresh what you covered
                in your training.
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
          ) : (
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
          )}
        </section>
        {topics.length > 0 ? (
          <ol className="lesson-list">
            {topics.map((topic, index) => {
              // A topic with no questions yet is kept inactive: greyed out and
              // labelled "Coming soon" — never open, never "locked" (Essentials
              // of Merchandising builds one topic only: Protecting Our Shelf Space).
              const topicInactive = Boolean(topic.inactive);
              // Sequential unlock (owner review, Dec 2026): a topic opens only
              // once every earlier topic is complete, and a topic is only
              // complete once its questions AND its TRY are done — so the TRY
              // cannot be skipped on the way to the next topic. In rewind mode
              // everything is reachable, and the demo instance lifts the lock
              // entirely (production enforces it).
              const isOpen =
                !topicInactive &&
                (unlockAll ||
                  isRewind ||
                  topics.slice(0, index).every((t) => t.completed));
              const needsTry =
                isOpen &&
                !topic.completed &&
                Boolean(topic.questionsDone) &&
                Boolean(topic.tryRequired) &&
                !topic.tryDone;
              const cls = topic.completed
                ? "lesson-row is-done has-art"
                : topicInactive || !isOpen
                  ? "lesson-row is-locked has-art"
                  : "lesson-row is-current has-art";
              const status = topic.completed
                ? "Completed"
                : topicInactive
                  ? "Coming soon"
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
                    {topicInactive ? null : (
                      <span className="lesson-meta">
                        {topic.total > 0
                          ? `${Math.round((topic.answered / topic.total) * 100)}% completed`
                          : "Content coming soon"}
                      </span>
                    )}
                  </span>
                  <span
                    className={
                      !topicInactive && (topic.completed || isOpen)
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
            href={`/courses/${courseId}/try${tryTopic.tryActivityId ? `?activity=${tryTopic.tryActivityId}` : ""}`}
            className="btn-gradient"
            style={{ marginBottom: 10 }}
          >
            Start the TRY
          </Link>
        ) : null}

        <button
          type="button"
          className="btn-gradient"
          onClick={() => setStage(imageOnly ? "questions" : "topic")}
        >
          Continue
        </button>
      </section>
    );
  }

  if (stage === "topic") {
    return (
      <section
        className="card welcome-card has-art"
        style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
      >
        <h1 className="welcome-title">{firstTopic?.name ?? lesson.name}</h1>
        <p className="lede">{topicIntro ?? ""}</p>

        {!isRewind && !topicImage && (
          <CourseVideo
            title={firstTopic?.name ?? lesson.name}
            onEnded={handleVideoEnd}
            source={topicVideo ?? undefined}
          />
        )}
        {topicImage ? (
          <Image
            className="topic-image"
            src={topicImage.src}
            alt={topicImage.alt}
            width={1376}
            height={768}
            sizes="(max-width: 699px) 92vw, 428px"
          />
        ) : null}
        {topicImage?.explanation && topicImage.explanation.length > 0 ? (
          <ul className="topic-explain">
            {topicImage.explanation.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        {!isRewind && !topicImage && !videoWatched ? (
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
      hasTry={hasTry}
      questionTopics={questionTopics}
      mode={lessonMode}
    />
  );
}
