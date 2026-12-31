import { NextResponse } from "next/server";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { scoreBurst } from "../../../../lib/domain/scoring.ts";
import { POINT_RULES } from "../../../../lib/domain/points.ts";

/**
 * Complete today's DailyChallenge, 5.6 and 6.5.
 *
 * Writes the score and duration, awards points through the ledger, advances the
 * streak, and checks the badges that a completed DailyChallenge can earn.
 *
 * Idempotent: the ledger's unique constraint on (learner, source type, source id)
 * means a repeated call cannot double-award.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let body: { DailyChallengeId?: unknown; durationMs?: unknown };
  try {
    body = (await request.json()) as { DailyChallengeId?: unknown; durationMs?: unknown };
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const DailyChallengeId = typeof body.DailyChallengeId === "string" ? body.DailyChallengeId : null;
  const durationMs =
    typeof body.durationMs === "number" && body.durationMs >= 0
      ? Math.round(body.durationMs)
      : null;
  if (!DailyChallengeId) {
    return NextResponse.json({ error: "A DailyChallenge is required" }, { status: 400 });
  }

  const db = createServiceClient();

  // Ownership: the DailyChallenge must belong to this learner.
  const { data: DailyChallenge } = await db
    .from("DailyChallenges")
    .select("id, learner_id, local_date, status, is_baseline, programme_id")
    .eq("id", DailyChallengeId)
    .maybeSingle();

  if (!DailyChallenge || DailyChallenge.learner_id !== learner.learnerId) {
    return NextResponse.json({ error: "DailyChallenge not found" }, { status: 404 });
  }

  const alreadyComplete = DailyChallenge.status === "completed";
  // Every point award is attributed to the challenge's programme, so the
  // leaderboard can show a per-course board.
  const programmeId = (DailyChallenge.programme_id as string | null) ?? null;

  const { data: attempts } = await db
    .from("attempts")
    .select("id, correct, is_baseline, is_practice, is_probe, confidence, rung_before")
    .eq("DailyChallenge_id", DailyChallengeId);

  const scoredAttempts = (attempts ?? []) as Array<{
    id: string;
    correct: boolean;
    is_baseline: boolean;
    is_practice: boolean;
    is_probe: boolean;
    confidence: string | null;
    rung_before: number | null;
  }>;

  // Scoring lives in one tested function, so a probe is treated exactly like any
  // other attempt and that rule cannot drift (AC-55).
  const { score, correct: correctCount } = scoreBurst(
    scoredAttempts.map((a) => ({
      correct: a.correct,
      isBaseline: a.is_baseline,
      isProbe: a.is_probe,
      isPractice: a.is_practice,
    })),
  );

  const scored = scoredAttempts.filter((a) => !a.is_baseline);

  if (!alreadyComplete) {
    await db
      .from("DailyChallenges")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        score,
        duration_ms: durationMs,
      })
      .eq("id", DailyChallengeId);
  }

  // A baseline DailyChallenge awards nothing (AC-66).
  let awardedBurstPoints = 0;
  if (!DailyChallenge.is_baseline) {
    // Points for completing the DailyChallenge.
    const { error: DailyChallengeLedgerError } = await db.from("points_ledger").insert({
      learner_id: learner.learnerId,
      source_type: "DailyChallenge_complete",
      source_id: DailyChallengeId,
      programme_id: programmeId,
      base_points: POINT_RULES.DailyChallengeComplete,
    });
    if (!DailyChallengeLedgerError) awardedBurstPoints = POINT_RULES.DailyChallengeComplete;

    // Points per correct answer, keyed on the attempt so it cannot repeat.
    const correctAttempts = scored.filter((a) => a.correct);
    if (correctAttempts.length > 0) {
      await db.from("points_ledger").insert(
        correctAttempts.map((a) => ({
          learner_id: learner.learnerId,
          source_type: "correct" as const,
          source_id: a.id as string,
          programme_id: programmeId,
          base_points: POINT_RULES.correctAnswer,
        })),
      );
    }

    // Extra points for a correct answer given with full confidence on the
    // first attempt. Keyed on the attempt, so it cannot award twice.
    const confidentFirst = correctAttempts.filter(
      (a) => a.confidence === "certain" && a.rung_before === null,
    );
    if (confidentFirst.length > 0) {
      await db.from("points_ledger").insert(
        confidentFirst.map((a) => ({
          learner_id: learner.learnerId,
          source_type: "confident_first" as const,
          source_id: a.id as string,
          programme_id: programmeId,
          base_points: POINT_RULES.confidentFirstAttempt,
        })),
      );
    }

    // Streak: a completed DailyChallenge on a working day advances it.
    const { data: enrolment } = await db
      .from("enrolments")
      .select("programme_id")
      .eq("learner_id", learner.learnerId)
      .in("status", ["active", "paused"])
      .limit(1)
      .maybeSingle();

    if (enrolment) {
      const { data: existing } = await db
        .from("streaks")
        .select("current, longest, last_active_on")
        .eq("learner_id", learner.learnerId)
        .eq("programme_id", enrolment.programme_id as string)
        .maybeSingle();

      const localDate = DailyChallenge.local_date as string;
      const alreadyCounted =
        (existing?.last_active_on as string | null) === localDate;

      if (!existing) {
        await db.from("streaks").insert({
          learner_id: learner.learnerId,
          programme_id: enrolment.programme_id as string,
          current: 1,
          longest: 1,
          last_active_on: localDate,
        });
      } else if (!alreadyCounted) {
        const next = ((existing.current as number) ?? 0) + 1;
        await db
          .from("streaks")
          .update({
            current: next,
            longest: Math.max(next, (existing.longest as number) ?? 0),
            last_active_on: localDate,
          })
          .eq("learner_id", learner.learnerId)
          .eq("programme_id", enrolment.programme_id as string);
      }

      // Points for a regular day (a completed DailyChallenge on a working day). Keyed to
      // the DailyChallenge, so it is awarded once per day.
      if (!alreadyCounted) {
        await db.from("points_ledger").insert({
          learner_id: learner.learnerId,
          source_type: "streak_day",
          source_id: DailyChallengeId,
          programme_id: programmeId,
          base_points: POINT_RULES.dailyActive,
        });
      }
    }

    // Badges that a completed DailyChallenge can earn.
    const { count: DailyChallengesCompleted } = await db
      .from("DailyChallenges")
      .select("id", { count: "exact", head: true })
      .eq("learner_id", learner.learnerId)
      .eq("status", "completed")
      .eq("is_baseline", false);

    const { data: streakNow } = await db
      .from("streaks")
      .select("current, longest")
      .eq("learner_id", learner.learnerId)
      .limit(1)
      .maybeSingle();

    const toAward: Array<{ code: string; scope: string }> = [];
    if ((DailyChallengesCompleted ?? 0) >= 1) toAward.push({ code: "first_burst", scope: "lifetime" });
    if (((streakNow?.longest as number) ?? 0) >= 7) {
      toAward.push({ code: "streak_7", scope: "lifetime" });
    }

    for (const badge of toAward) {
      await db.from("learner_badges").upsert(
        {
          learner_id: learner.learnerId,
          badge_code: badge.code,
          scope_key: badge.scope,
        },
        { onConflict: "learner_id,badge_code,scope_key" },
      );
    }
  }

  return NextResponse.json({
    ok: true,
    score,
    correct: correctCount,
    total: scored.length,
    pointsAwarded: awardedBurstPoints,
    alreadyComplete,
    isBaseline: Boolean(DailyChallenge.is_baseline),
  });
}

export const dynamic = "force-dynamic";


