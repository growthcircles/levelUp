import { NextResponse } from "next/server";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { LIMITS, rateLimit } from "../../../../lib/auth/rate-limit.ts";
import { gradeAnswer, recordedFeedback } from "../../../../lib/services/lesson.ts";
import { SupabaseLessonRepository } from "../../../../lib/services/supabase-lesson-repo.ts";
import { acceptsAnswerNow } from "../../../../lib/services/freeze.ts";
import type { Response } from "../../../../lib/domain/question-types.ts";

interface Body {
  DailyChallengeId?: unknown;
  questionId?: unknown;
  /** New response shape (preferred). */
  response?: unknown;
  /** Legacy single_choice only. */
  answeredIndex?: unknown;
  confidence?: unknown;
  cardShown?: unknown;
}

const CONFIDENCE = new Set(["not_sure", "fairly_sure", "certain"]);

function invalid(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

/**
 * Grade one answer.
 *
 * The learner sends an index into the options as they were served. The server
 * owns the mapping back to the canonical index, so a client cannot claim a
 * different answer, and it never receives the answer key (AC-12, 8.5.2).
 */
export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const limit = rateLimit(
    `answer:${learner.learnerId}`,
    LIMITS.answerPerLearner.limit,
    LIMITS.answerPerLearner.windowMs,
  );
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return invalid("Malformed request");
  }

  const DailyChallengeId = typeof body.DailyChallengeId === "string" ? body.DailyChallengeId : null;
  const questionId =
    typeof body.questionId === "string" ? body.questionId : null;
  let response: Response | undefined;
  if (body.response && typeof body.response === "object") {
    response = body.response as Response;
  } else if (
    typeof body.answeredIndex === "number" &&
    Number.isInteger(body.answeredIndex) &&
    body.answeredIndex >= 0
  ) {
    // Legacy single_choice fallback.
    response = { index: body.answeredIndex };
  }
  const confidence =
    typeof body.confidence === "string" && CONFIDENCE.has(body.confidence)
      ? (body.confidence as "not_sure" | "fairly_sure" | "certain")
      : null;
  const cardShown = body.cardShown === true;

  if (!DailyChallengeId || !questionId || !response || !confidence) {
    return invalid(
      "DailyChallengeId, questionId, response (or legacy answeredIndex) and confidence are required",
    );
  }

  try {
    const repo = new SupabaseLessonRepository();

    // Ownership check: the DailyChallenge must belong to this learner. Without this a
    // learner could answer into another learner's DailyChallenge.
    const DailyChallenge = await repo.findBurstById(DailyChallengeId);
    if (!DailyChallenge || DailyChallenge.learnerId !== learner.learnerId) {
      return NextResponse.json({ error: "DailyChallenge not found" }, { status: 404 });
    }
    if (DailyChallenge.status === "completed") {
      return NextResponse.json({ error: "DailyChallenge already complete" }, { status: 409 });
    }

    const enrolments = await repo.getEnrolments(learner.learnerId);
    const primary = enrolments[0];
    if (!primary) {
      return NextResponse.json({ error: "No live enrolment" }, { status: 403 });
    }

    // A figure that has been published must not move. Once the cohort's final
    // summary exists, an answer is counted nowhere, so it is refused here rather
    // than saved and silently ignored (4.4.8, AC-43).
    const { decision } = await acceptsAnswerNow(learner.learnerId);
    if (!decision.accepted) {
      return NextResponse.json(
        { error: decision.reason ?? "This programme has closed." },
        { status: 409 },
      );
    }

    const items = await repo.getBurstItems(DailyChallengeId);
    const item = items.find((i) => i.questionId === questionId);
    if (!item) {
      return NextResponse.json(
        { error: "That question is not in this DailyChallenge" },
        { status: 404 },
      );
    }

    const outcome = await gradeAnswer(
      repo,
      learner.learnerId,
      DailyChallengeId,
      { questionId, response, confidence, cardShown },
      {
        today: localDateIn(learner.timezone),
        intervalProfile: primary.intervalProfile,
        // A practice slot is one served from tier 4; a probe is a measurement.
        isPractice: false,
        isBaseline: DailyChallenge.isBaseline,
        isProbe: item.isProbe,
        // The learner's index refers to the served order, so grading needs the
        // permutation that produced it.
        optionOrder: item.optionOrder,
      },
    );

    if (!outcome) {
      // The attempt is already recorded. Return the same feedback the first
      // request produced, so a duplicate tap or a retried request still shows
      // the result instead of a bare "already answered", which skipped the
      // question and hid what the learner was waiting for.
      const recorded = await recordedFeedback(repo, DailyChallengeId, questionId);
      if (recorded) {
        return NextResponse.json(recorded, { status: 200 });
      }
      // The question has gone. Not an error the learner should see as a failure.
      return NextResponse.json({ status: "already_answered" }, { status: 200 });
    }

    return NextResponse.json({
      correct: outcome.correct,
      // The served index and the text, so the reveal cannot point at the wrong
      // option on a shuffled question.
      correctIndex: outcome.correctServedIndex,
      correctServedIndex: outcome.correctServedIndex,
      correctServedIndices: outcome.correctServedIndices,
      correctText: outcome.correctText,
      explanation: outcome.explanation,
      teachback: outcome.teachback,
    });
  } catch (error) {
    console.error("grade answer failed", error);
    return NextResponse.json(
      { error: "Could not save your answer. Please try again." },
      { status: 500 },
    );
  }
}


