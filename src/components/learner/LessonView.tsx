"use client";

import { DailyChallengeRunner } from "./DailyChallengeRunner.tsx";
import type { SessionQuestion } from "../../lib/domain/lesson-session.ts";
import type { LessonSummary } from "../../lib/services/learner-lessons.ts";

interface ServedDailyChallenge {
  DailyChallengeId: string;
  isBaseline: boolean;
  questions: SessionQuestion[];
  answered?: Record<string, { correct: boolean; confidence: Confidence }>;
}

type Confidence = "not_sure" | "fairly_sure" | "certain";

/**
 * The first day's set for a lesson: the demo's daily challenge size (8) of
 * unique fresh questions. Later rounds (repeats) are separate
 * DailyChallenges.
 */
const DAY_QUESTION_LIMIT = 8;

export function LessonView({
  courseId,
  lesson,
  questions,
  DailyChallengeId,
  isBaseline,
  answered,
  hasTry = true,
  questionTopics,
  mode,
}: {
  courseId: string;
  lesson: LessonSummary;
  questions: SessionQuestion[];
  DailyChallengeId: string;
  isBaseline: boolean;
  answered?: Record<string, { correct: boolean; confidence: Confidence }>;
  /** False for courses with no TRY activity: no "Continue to the TRY" step. */
  hasTry?: boolean;
  /** LevelUp Sprint: question id → topic screen name, for the topic screens. */
  questionTopics?: Record<string, string>;
  /** LevelUp Forward or Rewind mode, passed through for the landing-card hue. */
  mode?: "forward" | "rewind";
}) {
  // Sprint serves its whole lesson — every topic — in one burst; other lessons
  // keep the day's question cap.
  const DailyChallenge: ServedDailyChallenge = {
    DailyChallengeId,
    isBaseline,
    questions: questionTopics ? questions : questions.slice(0, DAY_QUESTION_LIMIT),
    ...(answered ? { answered } : {}),
  };

  return (
    <DailyChallengeRunner
      DailyChallenge={DailyChallenge}
      courseId={courseId}
      hasTry={hasTry}
      questionTopics={questionTopics}
      mode={mode}
      // The lesson page (which wraps LessonIntro) already renders the
      // "Back to lessons" link above the card; do not repeat it inside.
      hideBackLink
    />
  );
}