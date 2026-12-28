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
}: {
  courseId: string;
  lesson: LessonSummary;
  questions: SessionQuestion[];
  DailyChallengeId: string;
  isBaseline: boolean;
  answered?: Record<string, { correct: boolean; confidence: Confidence }>;
}) {
  const DailyChallenge: ServedDailyChallenge = {
    DailyChallengeId,
    isBaseline,
    questions: questions.slice(0, DAY_QUESTION_LIMIT),
    ...(answered ? { answered } : {}),
  };

  return <DailyChallengeRunner DailyChallenge={DailyChallenge} courseId={courseId} />;
}