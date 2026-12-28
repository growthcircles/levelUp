import "server-only";

import type { AttemptRecord, MissionCounts } from "../domain/metrics.ts";
import type { TopicAttempt } from "../domain/gaps.ts";
import type { Digest } from "../domain/digest.ts";
import { buildCohortDigest } from "../domain/reporting.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * Load everything one cohort's digest needs, from the database.
 *
 * The queries are deliberately narrow: attempts, mission rows and enrolment
 * counts for one cohort. Nothing here reads a learner name, because the digest
 * cannot contain one (AC-68).
 */

function asDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export interface CohortDigestResult {
  digest: Digest;
  enrolled: number;
  claimed: number;
  activity: boolean;
}

export async function loadCohortDigest(
  cohortId: string,
  periodStart: Date,
  periodEnd: Date,
  db: Db = createServiceClient(),
): Promise<CohortDigestResult | null> {
  const { data: cohort, error } = await db
    .from("cohorts")
    .select(
      `id, org_id, programme_id, mode, start_date, window_start, window_end,
       organisation:organisations(name),
       programme:programmes(name, probe_gap_days)`,
    )
    .eq("id", cohortId)
    .maybeSingle();

  if (error || !cohort) return null;

  const org = cohort.organisation as unknown as { name: string } | null;
  const programme = cohort.programme as unknown as {
    name: string;
    probe_gap_days: number;
  } | null;

  // Enrolments give the roster and the learner set for every other query.
  const { data: enrolments } = await db
    .from("enrolments")
    .select("learner_id, status, expected_days")
    .eq("cohort_id", cohortId);

  const learnerIds = (enrolments ?? []).map((e) => e.learner_id as string);
  const enrolled = learnerIds.length;

  if (enrolled === 0) return null;

  const { data: learners } = await db
    .from("learners")
    .select("id, claimed_at, status")
    .in("id", learnerIds);

  const claimed = (learners ?? []).filter((l) => Boolean(l.claimed_at)).length;

  // Active means a DailyChallenge in the period.
  const { data: DailyChallenges } = await db
    .from("DailyChallenges")
    .select("learner_id, local_date, duration_ms, is_baseline, status")
    .in("learner_id", learnerIds)
    .gte("local_date", periodStart.toISOString().slice(0, 10))
    .lte("local_date", periodEnd.toISOString().slice(0, 10));

  const completedBursts = (DailyChallenges ?? []).filter(
    (b) => b.status === "completed" && !b.is_baseline,
  );
  const activeLearners = new Set(completedBursts.map((b) => b.learner_id as string));
  const durations = completedBursts
    .map((b) => b.duration_ms as number | null)
    .filter((d): d is number => typeof d === "number" && d > 0)
    .map((ms) => Math.round(ms / 1000));

  const expectedBursts = (enrolments ?? []).reduce(
    (n, e) => n + ((e.expected_days as number | null) ?? 0),
    0,
  );

  // Attempts in the period, with only the fields the measures need.
  const { data: attemptRows } = await db
    .from("attempts")
    .select(
      "learner_id, question_id, confidence, correct, is_probe, is_practice, is_taught_exposure, is_baseline, created_at",
    )
    .in("learner_id", learnerIds)
    .gte("created_at", periodStart.toISOString())
    .lte("created_at", `${periodEnd.toISOString().slice(0, 10)}T23:59:59.999Z`);

  const attempts: AttemptRecord[] = (attemptRows ?? []).map((a) => ({
    learnerId: a.learner_id as string,
    questionId: a.question_id as string,
    confidence: a.confidence as AttemptRecord["confidence"],
    correct: Boolean(a.correct),
    isProbe: Boolean(a.is_probe),
    isPractice: Boolean(a.is_practice),
    isTaughtExposure: Boolean(a.is_taught_exposure),
    isBaseline: Boolean(a.is_baseline),
  }));

  // Mission counts, the shape computeMeasures expects.
  const { data: missionRows } = await db
    .from("learner_missions")
    .select("learner_id, mission_id, status, opened_on")
    .in("learner_id", learnerIds)
    .order("opened_on", { ascending: true });

  const { data: submissions } = await db
    .from("mission_submissions")
    .select("learner_id, mission_id, status")
    .in("learner_id", learnerIds);

  // The first mission per learner is the mandatory-reviewed one (5.1.7), so the
  // counts have to know which rows those are.
  const firstMissionRow = new Map<string, string>();
  for (const row of missionRows ?? []) {
    const learner = row.learner_id as string;
    if (!firstMissionRow.has(learner)) {
      firstMissionRow.set(learner, row.mission_id as string);
    }
  }

  const submissionByLearnerMission = new Map<string, string>();
  for (const s of submissions ?? []) {
    submissionByLearnerMission.set(
      `${s.learner_id as string}:${s.mission_id as string}`,
      s.status as string,
    );
  }

  let firstDue = 0;
  let firstReviewed = 0;
  let laterDue = 0;
  let laterReviewed = 0;
  for (const [learner, missionId] of firstMissionRow) {
    const status = submissionByLearnerMission.get(`${learner}:${missionId}`);
    firstDue += 1;
    if (status === "reviewed") firstReviewed += 1;
  }
  for (const row of missionRows ?? []) {
    const learner = row.learner_id as string;
    if (firstMissionRow.get(learner) === row.mission_id) continue;
    const status = submissionByLearnerMission.get(
      `${learner}:${row.mission_id as string}`,
    );
    laterDue += 1;
    if (status === "reviewed") laterReviewed += 1;
  }

  const byStatus = new Map<string, number>();
  for (const s of submissions ?? []) {
    const key = s.status as string;
    byStatus.set(key, (byStatus.get(key) ?? 0) + 1);
  }

  const missions: MissionCounts = {
    opened: (missionRows ?? []).length,
    submitted: submissions?.length ?? 0,
    firstDue,
    firstReviewed,
    laterDue,
    laterReviewed,
    reviewed: byStatus.get("reviewed") ?? 0,
    rejected: byStatus.get("rejected") ?? 0,
    autoAccepted: byStatus.get("auto_accepted") ?? 0,
    pendingAtClose: byStatus.get("submitted") ?? 0,
  };

  // Topics and the per-topic attempt view the gap classifier needs.
  const { data: topics } = await db
    .from("topics")
    .select("id, name")
    .eq("programme_id", cohort.programme_id as string);

  const { data: questionTopics } = await db
    .from("questions")
    .select("id, topic_id, teach_first")
    .eq("programme_id", cohort.programme_id as string);

  const topicOf = new Map(
    (questionTopics ?? []).map((q) => [q.id as string, q.topic_id as string]),
  );
  const teachFirstOf = new Map(
    (questionTopics ?? []).map((q) => [q.id as string, Boolean(q.teach_first)]),
  );
  const topicName = new Map(
    (topics ?? []).map((t) => [t.id as string, t.name as string]),
  );

  // The first unaided attempt per learner and question, for the gap rules.
  const seen = new Set<string>();
  const firstUnaided = new Set<string>();
  for (const a of attempts) {
    if (a.isBaseline || a.isTaughtExposure || a.isPractice) continue;
    const key = `${a.learnerId}:${a.questionId}`;
    if (!seen.has(key)) {
      seen.add(key);
      firstUnaided.add(key);
    }
  }

  const topicAttempts: TopicAttempt[] = attempts
    .filter((a) => !a.isBaseline)
    .map((a) => {
      const topicId = topicOf.get(a.questionId) ?? "unknown";
      const key = `${a.learnerId}:${a.questionId}`;
      return {
        topicId,
        topicName: topicName.get(topicId) ?? topicId,
        questionId: a.questionId,
        correct: a.correct,
        confidence: a.confidence,
        isProbe: a.isProbe,
        isTaughtExposure: a.isTaughtExposure,
        isFirstUnaided: firstUnaided.has(key) && !a.isProbe,
        isTestFirstQuestion: !(teachFirstOf.get(a.questionId) ?? false),
      } satisfies TopicAttempt;
    });

  const { data: reviewTime } = await db
    .from("mission_submissions")
    .select("submitted_at, reviewed_at")
    .in("learner_id", learnerIds)
    .not("reviewed_at", "is", null);

  const reviewerMinutes = (reviewTime ?? []).reduce((total, r) => {
    const from = new Date(r.submitted_at as string).getTime();
    const to = new Date(r.reviewed_at as string).getTime();
    // Cap a single review at a sensible ceiling so one abandoned tab does not
    // distort the operator hours figure.
    const minutes = Math.min(Math.max((to - from) / 60_000, 0), 30);
    return total + minutes;
  }, 0);

  const digest = buildCohortDigest({
    organisationName: org?.name ?? "Unknown organisation",
    programmeName: programme?.name ?? "Unknown programme",
    periodStart,
    periodEnd,
    enrolled,
    claimed,
    active: activeLearners.size,
    DailyChallengesCompleted: completedBursts.length,
    DailyChallengesExpected: expectedBursts,
    DailyChallengeDurationsSeconds: durations,
    attempts,
    missions,
    retentionGapDays: programme?.probe_gap_days ?? 3,
    reviewerMinutes,
    topics: (topics ?? []).map((t) => ({
      id: t.id as string,
      name: t.name as string,
    })),
    topicAttempts,
    mode: cohort.mode as "reinforcement" | "standalone",
  });

  return {
    digest,
    enrolled,
    claimed,
    activity: attempts.length > 0,
  };
}

export { asDate };
