"use client";

import { useState } from "react";

import { CourseVideo } from "./CourseVideo.tsx";
import { LessonView } from "./LessonView.tsx";
import { getLessonIntro } from "../../lib/domain/course-mode.ts";
import type { CourseMode } from "../../lib/domain/course-mode.ts";
import type { LessonSummary } from "../../lib/services/learner-lessons.ts";
import type { SessionQuestion } from "../../lib/domain/lesson-session.ts";
import type { Confidence } from "../../lib/domain/types.ts";

interface LessonIntroProps {
  courseId: string;
  lesson: LessonSummary;
  questions: SessionQuestion[];
  DailyChallengeId: string;
  isBaseline: boolean;
  answered?: Record<string, { correct: boolean; confidence: Confidence }>;
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: CourseMode;
}

/**
 * The topic intro: the topic introduction first, then the lesson's video.
 * Once the video has ended, a button below the video becomes available, and
 * only clicking it leads to the questions.
 */
export function LessonIntro({ courseId, lesson, questions, DailyChallengeId, isBaseline, answered, mode }: LessonIntroProps) {
  const [videoEnded, setVideoEnded] = useState(false);
  const [showQuestions, setShowQuestions] = useState(false);
  const lessonMode: CourseMode = mode ?? "forward";
  // Rewind courses have no videos: the intro text leads straight to the questions.
  const isRewind = lessonMode === "rewind";

  if (!showQuestions) {
    return (
      <>
        {/* The four components every lesson runs through, in plain words
            (owner-approved copy, Dec 2026). Shown once, then out of the way. */}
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
        <p className="lesson-intro">{getLessonIntro(lesson.name, lessonMode)}</p>
        {!isRewind && <CourseVideo title={lesson.name} onEnded={() => setVideoEnded(true)} />}
        {(videoEnded || isRewind) ? (
          <button
            type="button"
            className="btn-gradient"
            onClick={() => setShowQuestions(true)}
          >
            {isRewind ? "Start questions" : "Continue"}
          </button>
        ) : null}
      </>
    );
  }

  return <LessonView courseId={courseId} lesson={lesson} questions={questions} DailyChallengeId={DailyChallengeId} isBaseline={isBaseline} answered={answered} />;
}