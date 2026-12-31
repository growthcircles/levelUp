import { NextResponse } from "next/server";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { LIMITS, rateLimit } from "../../../../lib/auth/rate-limit.ts";
import { submitScenarioAnswer } from "../../../../lib/services/scenarios.ts";

interface Body {
  programmeId?: unknown;
  slot?: unknown;
  scenarioKey?: unknown;
  choiceIndex?: unknown;
}

/**
 * Answer the open scenario card for one course.
 *
 * Graded server side: the answer key stays on the server, the first attempt in
 * a slot is final, and a correct first answer earns the scenario bonus through
 * the points ledger.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const limit = rateLimit(
    `scenario:${learner.learnerId}`,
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
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const programmeId = typeof body.programmeId === "string" ? body.programmeId : null;
  const scenarioKey = typeof body.scenarioKey === "string" ? body.scenarioKey : null;
  const slot = body.slot === 0 || body.slot === 1 ? body.slot : null;
  const choiceIndex =
    typeof body.choiceIndex === "number" &&
    Number.isInteger(body.choiceIndex) &&
    body.choiceIndex >= 0
      ? body.choiceIndex
      : null;

  if (!programmeId || !scenarioKey || slot === null || choiceIndex === null) {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  try {
    const outcome = await submitScenarioAnswer(
      learner.learnerId,
      learner.timezone,
      learner.weekStart,
      { programmeId, slot, scenarioKey, choiceIndex },
    );

    if (!outcome.ok) {
      if (outcome.reason === "not_enrolled") {
        return NextResponse.json(
          { error: "You are not enrolled on that course." },
          { status: 403 },
        );
      }
      if (outcome.reason === "closed") {
        return NextResponse.json(
          { error: "That scenario has closed. A new card is waiting for you." },
          { status: 409 },
        );
      }
      if (outcome.reason === "invalid") {
        return NextResponse.json({ error: "That answer is not valid." }, { status: 400 });
      }
      return NextResponse.json(
        { error: "Could not save your answer. Try again." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      correct: outcome.result.correct,
      correctIndex: outcome.result.correctIndex,
      choiceIndex: outcome.result.choiceIndex,
      feedback: outcome.result.feedback,
      pointsAwarded: outcome.result.pointsAwarded,
      alreadyAnswered: outcome.alreadyAnswered,
    });
  } catch (error) {
    console.error("scenario answer failed", error);
    return NextResponse.json(
      { error: "Could not save your answer. Try again." },
      { status: 500 },
    );
  }
}
