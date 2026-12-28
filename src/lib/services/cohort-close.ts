import "server-only";

import { createServiceClient } from "../supabase/service.ts";
import { buildCohortDigest } from "../domain/reporting.ts";
import { summaryDateFor, freezeTimeFor } from "../domain/freeze.ts";
import type { AttemptRecord } from "../domain/metrics.ts";
import type { MissionCounts } from "../domain/metrics.ts";

/**
 * Closing a cohort, 4.4.6 to 4.4.9 and 6.9.
 *
 * Two steps, deliberately separate:
 *
 *   1. freeze: set frozen_at once the freeze point passes, so no further nightly
 *      recomputation happens for this cohort
 *   2. summarise: compute the final figures once, and store them in
 *      nightly_summary. From that moment the stored row is the report, never a
 *      recomputation
 *
 * The order matters. Freezing first means the last night's numbers cannot move,
 * and storing the summary is what finally stops answers arriving (AC-43).
 */

export interface FrozenCohort {
  cohortId: string;
  programmeName: string;
  summaryOn: string;
  payload: Record<string, unknown>;
  fingerprint: string;
}

export interface FreezeRunSummary {
  frozen: number;
  summarised: number;
  cohorts: FrozenCohort[];
  errors: string[];
}

/** Everything the final summary needs for one cohort, read once. */
async function gatherCohortFacts(cohortId: string): Promise<{
  windowEnd: Date;
  frozenAt: Date | null;
  organisationName: string;
  programmeName: string;
  enrolled: number;
  claimed: number;
  active: number;
  attempts: AttemptRecord[];
  missions: MissionCounts;
  DailyChallengesCompleted: number;
  DailyChallengesExpected: number;
  DailyChallengeDurationsSeconds: number[];
  reviewerMinutes: number;
  topics: Array<{ id: string; name: string }>;
} | null> {
  const db = createServiceClient();

  const { data: cohort } = await db
    .from("cohorts")
    .select("id, org_id, programme_id, window_end, frozen_at")
    .eq("id", cohortId)
    .maybeSingle();
  if (!cohort) return null;

  const row = cohort as {
    org_id: string;
    programme_id: string;
    window_end: string;
    frozen_at: string | null;
  };

  const [{ data: org }, { data: programme }] = await Promise.all([
    db.from("organisations").select("name").eq("id", row.org_id).maybeSingle(),
    db
      .from("programmes")
      .select("name")
      .eq("id", row.programme_id)
      .maybeSingle(),
  ]);

  const { data: enrolments } = await db
    .from("enrolments")
    .select("learner_id, status")
    .eq("cohort_id", cohortId);
  const learners = (enrolments ?? []) as Array<{ learner_id: string; status: string }>;
  const learnerIds = learners.map((e) => e.learner_id);

  if (learnerIds.length === 0) {
    return {
      windowEnd: new Date(`${row.window_end}T00:00:00.000Z`),
      frozenAt: row.frozen_at ? new Date(row.frozen_at) : null,
      organisationName: (org as { name?: string } | null)?.name ?? "Client",
      programmeName: (programme as { name?: string } | null)?.name ?? "Programme",
      enrolled: 0,
      claimed: 0,
      active: 0,
      attempts: [],
      missions: emptyMissions(),
      DailyChallengesCompleted: 0,
      DailyChallengesExpected: 0,
      DailyChallengeDurationsSeconds: [],
      reviewerMinutes: 0,
      topics: [],
    };
  }

  const [{ data: learnerRows }, { data: attemptRows }, { data: DailyChallengeRows }, { data: submissions }, { data: topics }] =
    await Promise.all([
      db
        .from("learners")
        .select("id, claimed_at, status")
        .in("id", learnerIds),
      db
        .from("attempts")
        .select(
          "question_id, correct, confidence, is_probe, is_practice, is_taught_exposure, is_baseline, learner_id, rung_after",
        )
        .in("learner_id", learnerIds),
      db
        .from("DailyChallenges")
        .select("id, status, duration_ms")
        .in("learner_id", learnerIds),
      db
        .from("mission_submissions")
        .select("id, learner_id, status")
        .in("learner_id", learnerIds),
      db
        .from("topics")
        .select("id, name")
        .eq("programme_id", row.programme_id),
    ]);

  const lRows = (learnerRows ?? []) as Array<{
    id: string;
    claimed_at: string | null;
    status: string;
  }>;
  const aRows = (attemptRows ?? []) as Array<{
    question_id: string;
    correct: boolean;
    confidence: string;
    is_probe: boolean;
    is_practice: boolean;
    is_taught_exposure: boolean;
    is_baseline: boolean;
    learner_id: string;
    rung_after: number | null;
  }>;
  const bRows = (DailyChallengeRows ?? []) as Array<{
    id: string;
    status: string;
    duration_ms: number | null;
  }>;
  const sRows = (submissions ?? []) as Array<{
    id: string;
    learner_id: string;
    status: string;
  }>;

  const completed = bRows.filter((b) => b.status === "completed");

  const missions: MissionCounts = {
    opened: sRows.length,
    submitted: sRows.length,
    firstDue: 0,
    firstReviewed: 0,
    laterDue: 0,
    laterReviewed: 0,
    reviewed: sRows.filter((s) => s.status === "reviewed").length,
    rejected: sRows.filter((s) => s.status === "rejected").length,
    autoAccepted: sRows.filter((s) => s.status === "auto_accepted").length,
    pendingAtClose: sRows.filter((s) => s.status === "submitted").length,
  };

  return {
    windowEnd: new Date(`${row.window_end}T00:00:00.000Z`),
    frozenAt: row.frozen_at ? new Date(row.frozen_at) : null,
    organisationName: (org as { name?: string } | null)?.name ?? "Client",
    programmeName: (programme as { name?: string } | null)?.name ?? "Programme",
    enrolled: lRows.length,
    claimed: lRows.filter((l) => l.claimed_at).length,
    active: lRows.filter((l) => l.status === "active").length,
    attempts: aRows.map((a) => ({
      questionId: a.question_id,
      correct: a.correct,
      confidence: a.confidence as AttemptRecord["confidence"],
      isProbe: a.is_probe,
      isPractice: a.is_practice,
      isTaughtExposure: a.is_taught_exposure,
      isBaseline: a.is_baseline,
      learnerId: a.learner_id,
      rungAfter: a.rung_after,
    })),
    missions,
    DailyChallengesCompleted: completed.length,
    DailyChallengesExpected: learnerIds.length * 10,
    DailyChallengeDurationsSeconds: completed
      .map((b) => (b.duration_ms ?? 0) / 1000)
      .filter((s) => s > 0),
    reviewerMinutes: 0,
    topics: (topics ?? []) as Array<{ id: string; name: string }>,
  };
}

function emptyMissions(): MissionCounts {
  return {
    opened: 0,
    submitted: 0,
    firstDue: 0,
    firstReviewed: 0,
    laterDue: 0,
    laterReviewed: 0,
    reviewed: 0,
    rejected: 0,
    autoAccepted: 0,
    pendingAtClose: 0,
  };
}

/**
 * Freeze every cohort whose freeze point has passed, then store its final summary.
 *
 * Idempotent: a cohort already frozen with a stored summary is skipped, so a
 * repeated run cannot overwrite a published figure.
 */
export async function runCohortClose(now: Date = new Date()): Promise<FreezeRunSummary> {
  const db = createServiceClient();
  const out: FreezeRunSummary = { frozen: 0, summarised: 0, cohorts: [], errors: [] };

  const { data: cohorts, error } = await db
    .from("cohorts")
    .select("id, window_end, frozen_at")
    .order("window_end", { ascending: true });

  if (error) {
    out.errors.push(error.message);
    return out;
  }

  for (const raw of (cohorts ?? []) as Array<{
    id: string;
    window_end: string;
    frozen_at: string | null;
  }>) {
    const windowEnd = new Date(`${raw.window_end}T00:00:00.000Z`);
    const freezeAt = freezeTimeFor(windowEnd);
    if (now.getTime() < freezeAt.getTime()) continue;

    const summaryOn = summaryDateFor(windowEnd).toISOString().slice(0, 10);

    // Already summarised: leave the published figure alone.
    const { data: existing } = await db
      .from("nightly_summary")
      .select("payload")
      .eq("cohort_id", raw.id)
      .eq("computed_on", summaryOn)
      .maybeSingle();

    if (existing) continue;

    // Freeze first, so no recomputation can change the night's numbers.
    if (!raw.frozen_at) {
      const { error: freezeError } = await db
        .from("cohorts")
        .update({ frozen_at: freezeAt.toISOString() })
        .eq("id", raw.id)
        .is("frozen_at", null);
      if (freezeError) {
        out.errors.push(`${raw.id}: ${freezeError.message}`);
        continue;
      }
      out.frozen += 1;
    }

    try {
      const facts = await gatherCohortFacts(raw.id);
      if (!facts) continue;

      const digest = buildCohortDigest({
        organisationName: facts.organisationName,
        programmeName: facts.programmeName,
        periodStart: windowEnd,
        periodEnd: windowEnd,
        enrolled: facts.enrolled,
        claimed: facts.claimed,
        active: facts.active,
        DailyChallengesCompleted: facts.DailyChallengesCompleted,
        DailyChallengesExpected: facts.DailyChallengesExpected,
        DailyChallengeDurationsSeconds: facts.DailyChallengeDurationsSeconds,
        attempts: facts.attempts,
        missions: facts.missions,
        retentionGapDays: 7,
        reviewerMinutes: facts.reviewerMinutes,
        topics: facts.topics,
        topicAttempts: [],
        mode: "reinforcement",
      });

      const payload = {
        firstAttemptAccuracy: digest.headline.display,
        headlineSample: digest.headline.sample,
        supporting: digest.supporting.map((f) => ({
          label: f.label,
          display: f.display,
          sample: f.sample,
        })),
        participation: digest.participation.map((f) => ({
          label: f.label,
          display: f.display,
          sample: f.sample,
        })),
        evidence: digest.evidence.map((f) => ({
          label: f.label,
          display: f.display,
          sample: f.sample,
        })),
        pendingAtClose: facts.missions.pendingAtClose,
        reviewed: facts.missions.reviewed,
        autoAccepted: facts.missions.autoAccepted,
        hasWithheld: digest.hasWithheld,
      };

      const { error: insertError } = await db.from("nightly_summary").insert({
        cohort_id: raw.id,
        computed_on: summaryOn,
        payload,
      });

      if (insertError) {
        out.errors.push(`${raw.id}: ${insertError.message}`);
        continue;
      }

      out.summarised += 1;
      out.cohorts.push({
        cohortId: raw.id,
        programmeName: facts.programmeName,
        summaryOn,
        payload,
        fingerprint: JSON.stringify(payload),
      });
    } catch (error) {
      out.errors.push(`${raw.id}: ${(error as Error).message}`);
    }
  }

  return out;
}
