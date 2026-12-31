import "server-only";

import { gatesEnforced } from "../config/instance.ts";
import { addDays, isWorkingDay, weekStartOf } from "../domain/calendar.ts";
import { levelProgress, type LevelProgress } from "../domain/levels.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * Everything the learner home needs.
 *
 * The home screen carries the game layer: streak, points, level, badges. None of
 * that appears in client reporting (5.1.2).
 */

export interface BadgeProgress {
  code: string;
  name: string;
  description: string;
  earned: boolean;
  /** What is left to win it, for example "1 DailyChallenge away". */
  remaining: string | null;
  /** How many units are left, for ordering. */
  remainingCount: number;
  /** 0 to 1, for a small progress hint. */
  progress: number;
}

export interface LearnerHome {
  displayName: string;
  firstName: string;
  /** The programme this home view is for, so the course page can guard it. */
  programmeId: string | null;
  programmeName: string | null;
  cohortWindowEnd: Date | null;
  /** Where the learner works, for context on the screen. */
  storeName: string | null;

  DailyChallengeDoneToday: boolean;
  nextBurstOn: Date | null;

  /** Day of the programme, in working days, for the progress bar. */
  dayOfProgramme: number;
  programmeWorkingDays: number;
  /** True before the learner's first completed DailyChallenge. */
  isFirstEver: boolean;

  streak: { current: number; longest: number };
  points: number;
  level: LevelProgress;

  badges: Array<{ code: string; name: string; awardedAt: Date }>;
  /** Next one or two badges to aim at, plus the full catalogue for /badges. */
  nextBadges: BadgeProgress[];
  badgeCatalogue: BadgeProgress[];
  badgesEarned: number;

  openMission: {
    title: string;
    dueAt: Date;
    brief: string;
    why: string;
    suggestedMinutes: number | null;
    /** Position in the programme, for "Mission 1 of 3". */
    ordinal: number;
    total: number;
  } | null;

  /** Calibration: certain attempts, and how many were wrong. */
  calibration: {
    measured: boolean;
    wrongRate: number | null;
    certainAttempts: number;
  };

  stages: Array<{
    id: string;
    name: string;
    questions: number;
    seen: number;
    mastered: number;
    progress: number;
    /** No questions yet: the topic is kept inactive and shown as "Coming soon". */
    inactive: boolean;
  }>;

  totals: {
    DailyChallengesCompleted: number;
    questionsAnswered: number;
    masteredItems: number;
  };
}

function asDate(value: unknown): Date {
  if (value instanceof Date) {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }
  return new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`);
}

/** Working days between two dates, inclusive of both ends. */
function workingDaysBetween(
  from: Date,
  to: Date,
  workingDays: number[],
): number {
  let count = 0;
  let cursor = from;
  let guard = 0;
  while (cursor.getTime() <= to.getTime() && guard < 400) {
    if (isWorkingDay(cursor, workingDays)) count += 1;
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return count;
}

/**
 * What is left before a badge is won. A locked badge with no path is
 * decoration, so every badge states its distance.
 */
function badgeDistance(
  code: string,
  stats: {
    DailyChallenges: number;
    longestStreak: number;
    mastered: number;
    missionsSubmitted: number;
    missionsTotal: number;
    perfectWeeks: number;
    expectedBursts: number;
    calibrationFlipped: number;
  },
): { remaining: string | null; remainingCount: number; progress: number } {
  const rule = (have: number, need: number, noun: string) => {
    const left = Math.max(0, need - have);
    return {
      remaining: left === 0 ? "Ready" : `${left} ${noun}${left === 1 ? "" : "s"} away`,
      remainingCount: left,
      progress: need === 0 ? 1 : Math.min(1, have / need),
    };
  };

  switch (code) {
    case "first_burst":
      return rule(stats.DailyChallenges, 1, "DailyChallenge");
    case "streak_7":
      return rule(stats.longestStreak, 7, "day");
    case "five_mastered":
      return rule(stats.mastered, 5, "item");
    case "calibration_fixed":
      return rule(stats.calibrationFlipped, 5, "fix");
    case "mission_first":
      return rule(stats.missionsSubmitted, 1, "mission");
    case "missions_all":
      return rule(stats.missionsSubmitted, Math.max(1, stats.missionsTotal), "mission");
    case "perfect_week":
      return rule(stats.perfectWeeks, 1, "perfect week");
    case "programme_complete":
      return rule(stats.DailyChallenges, Math.max(1, stats.expectedBursts), "DailyChallenge");
    default:
      return { remaining: null, remainingCount: 99, progress: 0 };
  }
}

export async function loadLearnerHome(
  learnerId: string,
  today: Date,
  db: Db = createServiceClient(),
  forProgramme?: string,
): Promise<LearnerHome | null> {
  const todayKey = today.toISOString().slice(0, 10);

  // Every query that only needs the learner id runs in one round. The previous
  // version awaited twenty of them in sequence, and with the database in Mumbai
  // and the function in Washington that alone took about four seconds.
  //
  // Stage 1: everything keyed by learner id.
  const [
    learnerResult,
    enrolmentResult,
    todayBurstResult,
    ledgerResult,
    DailyChallengesCompletedResult,
    scoredSlotsResult,
    missionsOpenedResult,
    reviewedMissionsResult,
    badgeRowsResult,
    catalogueResult,
    masteredResult,
    certainResult,
    missionRowsResult,
    missionsSubmittedResult,
  ] = await Promise.all([
    db
      .from("learners")
      .select(
        "id, org_id, full_name, display_name, released_at, primary_location_id",
      )
      .eq("id", learnerId)
      .maybeSingle(),
    (() => {
      // A course hub page names its programme, so only that enrolment is read.
      // The picker home reads the most recent, which is the original behaviour.
      let query = db
        .from("enrolments")
        .select(
          `id, programme_id, cohort_id, calendar_days, expected_days, enrolled_at,
           programme:programmes(name, length_days, DailyChallenge_size),
           cohort:cohorts(window_end, start_date)`,
        )
        .eq("learner_id", learnerId)
        .in("status", ["active", "paused"])
        .order("enrolled_at", { ascending: false });
      if (forProgramme) query = query.eq("programme_id", forProgramme);
      return query.limit(1).maybeSingle();
    })(),
    db
      .from("DailyChallenges")
      .select("id, status, programme_id")
      .eq("learner_id", learnerId)
      .eq("local_date", todayKey),
    db
      .from("points_ledger")
      .select("base_points, multiplier, provisional")
      .eq("learner_id", learnerId)
      .is("reversed_at", null),
    db
      .from("DailyChallenges")
      .select("id", { count: "exact", head: true })
      .eq("learner_id", learnerId)
      .eq("status", "completed")
      .eq("is_baseline", false),
    db
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .eq("learner_id", learnerId)
      .eq("is_baseline", false)
      .eq("is_practice", false)
      .eq("is_probe", false),
    db
      .from("learner_missions")
      .select("id", { count: "exact", head: true })
      .eq("learner_id", learnerId),
    db
      .from("mission_submissions")
      .select("id", { count: "exact", head: true })
      .eq("learner_id", learnerId)
      .eq("status", "reviewed"),
    db
      .from("learner_badges")
      .select("badge_code, awarded_at, badge:badges(name)")
      .eq("learner_id", learnerId)
      .order("awarded_at", { ascending: false }),
    db.from("badges").select("code, name, description").order("code"),
    db
      .from("question_states")
      .select("id", { count: "exact", head: true })
      .eq("learner_id", learnerId)
      .gte("rung", 3),
    db
      .from("attempts")
      .select("correct")
      .eq("learner_id", learnerId)
      .eq("confidence", "certain")
      .eq("is_baseline", false),
    db
      .from("learner_missions")
      .select(
        `id, due_at, status, opened_on,
         mission:missions(title, brief, why, suggested_minutes, programme_id)`,
      )
      .eq("learner_id", learnerId)
      .order("opened_on", { ascending: true }),
    db
      .from("mission_submissions")
      .select("id", { count: "exact", head: true })
      .eq("learner_id", learnerId),
  ]);

  const learner = learnerResult.data;
  if (!learner) return null;
  if (learner.released_at) return null;

  const displayName =
    (learner.display_name as string) ?? (learner.full_name as string) ?? "there";
  const firstName = displayName.split(" ")[0] ?? displayName;

  const enrolment = enrolmentResult.data;

  const programme = enrolment?.programme as unknown as
    | { name: string; length_days: number; DailyChallenge_size: number }
    | null;
  const cohort = enrolment?.cohort as unknown as
    | { window_end: string; start_date: string }
    | null;

  const workingDays = (enrolment?.calendar_days as number[]) ?? [1, 2, 3, 4, 5];

  // Stage 2: things that need the enrolment's programme id, or the learner's
  // location. One round instead of four.
  const programmeId = (enrolment?.programme_id as string) ?? null;
  const [locationResult, streakResult, topicsResult, missionsTotalResult] =
    await Promise.all([
      learner.primary_location_id
        ? db
            .from("locations")
            .select("name")
            .eq("id", learner.primary_location_id as string)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      programmeId
        ? db
            .from("streaks")
            .select("current, longest")
            .eq("learner_id", learnerId)
            .eq("programme_id", programmeId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      programmeId
        ? db
            .from("topics")
            .select("id, name, sort_order")
            .eq("programme_id", programmeId)
            .order("sort_order", { ascending: true })
        : Promise.resolve({ data: null }),
      programmeId
        ? db
            .from("missions")
            .select("id", { count: "exact", head: true })
            .eq("programme_id", programmeId)
            .eq("status", "published")
        : Promise.resolve({ count: 0 }),
    ]);

  const storeName = (locationResult.data?.name as string) ?? null;
  const streakRow = streakResult.data;
  const topics = topicsResult.data;
  const missionsTotal = missionsTotalResult.count ?? 0;

  // ---- today's DailyChallenge (one per course, so match this programme)
  // The demo instance is gate-free: a finished day never shows "done for today",
  // so the hub keeps offering Begin. Production keeps the once-per-day gate.
  const todayBursts = todayBurstResult.data ?? [];
  const DailyChallengeDoneToday =
    gatesEnforced() &&
    todayBursts.some(
    (b) =>
      b.status === "completed" &&
      (!programmeId || (b.programme_id as string) === programmeId),
  );

  // ---- day of programme
  const start = cohort ? asDate(cohort.start_date) : today;
  const dayOfProgramme = Math.max(1, workingDaysBetween(start, today, workingDays));
  const programmeWorkingDays = programme?.length_days ?? 0;

  // ---- points
  const ledger = ledgerResult.data;
  const confirmedPoints = (ledger ?? [])
    .filter((r) => !r.provisional)
    .reduce(
      (sum, r) =>
        sum + Math.round((r.base_points as number) * Number(r.multiplier ?? 1)),
      0,
    );

  const DailyChallengesCompleted = DailyChallengesCompletedResult.count;
  const scoredSlots = scoredSlotsResult.count;
  const missionsOpened = missionsOpenedResult.count;
  const reviewedMissions = reviewedMissionsResult.count;
  const badgeRows = badgeRowsResult.data;
  const catalogue = catalogueResult.data;
  const mastered = masteredResult.count ?? 0;
  const certain = certainResult.data;
  const missionRows = missionRowsResult.data;
  // Mission rows span every programme the learner is on. This day view is for
  // one programme, so only that programme's rows count. Without this filter the
  // latest row overall was shown as this course's mission, which put a Giving
  // Feedback mission inside Shelf Standards.
  const scopedMissionRows = programmeId
    ? (missionRows ?? []).filter(
        (r) =>
          (r.mission as unknown as { programme_id?: string })?.programme_id ===
          programmeId,
      )
    : (missionRows ?? []);
  const missionsSubmitted = missionsSubmittedResult.count;

  // Weeks the programme touches, the ceiling for perfect weeks (5.6, D4).
  let perfectWeeksAvailable = 0;
  if (enrolment && programme) {
    const enrolledAt = (enrolment as unknown as { enrolled_at?: string }).enrolled_at;
    const wStart = enrolledAt ? asDate(enrolledAt) : today;
    const wEnd = cohort ? asDate(cohort.window_end) : today;
    const weeks = new Set<string>();
    let cursor = wStart;
    let guard = 0;
    while (cursor.getTime() <= wEnd.getTime() && guard < 400) {
      weeks.add(weekStartOf(cursor, 7).toISOString().slice(0, 10));
      cursor = addDays(cursor, 1);
      guard += 1;
    }
    perfectWeeksAvailable = weeks.size;
  }

  const level = levelProgress(
    confirmedPoints,
    {
      scoredSlotsServed: scoredSlots ?? 0,
      DailyChallengesCompleted: DailyChallengesCompleted ?? 0,
      missionsOpened: missionsOpened ?? 0,
      perfectWeeksAvailable: Math.max(perfectWeeksAvailable, 1),
    },
    { hasReviewedMission: (reviewedMissions ?? 0) > 0 },
  );

  const earnedCodes = new Set((badgeRows ?? []).map((r) => r.badge_code as string));

  // Stage 3: the stage detail needs the programme id for questions, plus the
  // learner's question states. One round instead of two.
  let stages: LearnerHome["stages"] = [];
  if (programmeId && topics && topics.length > 0) {
    const stageTopicIds = topics.map((t) => t.id as string);
    const [questionsResult, statesResult, subtopicsResult, activitiesResult, tryResult] =
      await Promise.all([
        db
          .from("questions")
          .select("id, topic_id")
          .eq("programme_id", programmeId),
        db
          .from("question_states")
          .select("question_id, rung, times_seen")
          .eq("learner_id", learnerId),
        db
          .from("subtopics")
          .select("id, topic_id")
          .in("topic_id", stageTopicIds),
        db
          .from("activities")
          .select("id, subtopic_id")
          .eq("programme_id", programmeId)
          .eq("kind", "try")
          .eq("status", "published"),
        db
          .from("try_submissions")
          .select("activity_id")
          .eq("learner_id", learnerId),
      ]);

    const questions = questionsResult.data;
    const states = statesResult.data;

    // Onboarding weeks have no quiz questions: their TRY tasks are the progress.
    const subtopicIdsByTopic = new Map<string, string[]>();
    for (const s of subtopicsResult.data ?? []) {
      const topicId = s.topic_id as string;
      const list = subtopicIdsByTopic.get(topicId);
      if (list) list.push(s.id as string);
      else subtopicIdsByTopic.set(topicId, [s.id as string]);
    }
    const tryIdsBySubtopic = new Map<string, string[]>();
    for (const a of activitiesResult.data ?? []) {
      if (!a.subtopic_id) continue;
      const list = tryIdsBySubtopic.get(a.subtopic_id as string);
      if (list) list.push(a.id as string);
      else tryIdsBySubtopic.set(a.subtopic_id as string, [a.id as string]);
    }
    const doneTryIds = new Set(
      (tryResult.data ?? []).map((r) => r.activity_id as string),
    );

    const stateByQuestion = new Map(
      (states ?? []).map((s) => [s.question_id as string, s]),
    );

    // Group the questions once, rather than filtering the whole list per topic.
    const byTopic = new Map<string, string[]>();
    for (const q of questions ?? []) {
      const topicId = q.topic_id as string;
      const list = byTopic.get(topicId);
      if (list) list.push(q.id as string);
      else byTopic.set(topicId, [q.id as string]);
    }

    stages = topics.map((topic) => {
      const ids = byTopic.get(topic.id as string) ?? [];
      if (ids.length === 0) {
        const subIds = subtopicIdsByTopic.get(topic.id as string) ?? [];
        const tryIds = subIds.flatMap((subId) => tryIdsBySubtopic.get(subId) ?? []);
        const done = tryIds.filter((id) => doneTryIds.has(id)).length;
        return {
          id: topic.id as string,
          name: topic.name as string,
          questions: tryIds.length,
          seen: done,
          mastered: done,
          progress: tryIds.length === 0 ? 0 : done / tryIds.length,
          inactive: tryIds.length === 0,
        };
      }
      let seen = 0;
      let masteredCount = 0;
      for (const id of ids) {
        const s = stateByQuestion.get(id);
        if (!s) continue;
        if (((s.times_seen as number) ?? 0) > 0) seen += 1;
        if (((s.rung as number) ?? 0) >= 3) masteredCount += 1;
      }
      return {
        id: topic.id as string,
        name: topic.name as string,
        questions: ids.length,
        seen,
        mastered: masteredCount,
        progress: masteredCount / ids.length,
        inactive: false,
      };
    });
  }

  const certainAttempts = (certain ?? []).length;
  const certainWrong = (certain ?? []).filter((a) => !a.correct).length;

  // ---- open mission, with its position in the programme
  const latest = scopedMissionRows.at(-1);
  const missionBody = latest?.mission as unknown as {
    title: string;
    brief: string;
    why: string;
    suggested_minutes: number | null;
  } | null;

  const openMission =
    latest && latest.status === "open" && missionBody
      ? {
          title: missionBody.title,
          dueAt: new Date(latest.due_at as string),
          brief: missionBody.brief,
          why: missionBody.why,
          suggestedMinutes: missionBody.suggested_minutes ?? null,
          ordinal: scopedMissionRows.length,
          total: missionsTotal ?? scopedMissionRows.length,
        }
      : null;

  const badgeStats = {
    DailyChallenges: DailyChallengesCompleted ?? 0,
    longestStreak: (streakRow?.longest as number) ?? 0,
    mastered: mastered ?? 0,
    missionsSubmitted: missionsSubmitted ?? 0,
    missionsTotal: missionsTotal ?? 0,
    perfectWeeks: 0,
    expectedBursts: programmeWorkingDays,
    calibrationFlipped: 0,
  };

  const badgeCatalogue: BadgeProgress[] = (catalogue ?? []).map((b) => {
    const code = b.code as string;
    const earned = earnedCodes.has(code);
    const distance = badgeDistance(code, badgeStats);
    return {
      code,
      name: b.name as string,
      description: (b.description as string) ?? "",
      earned,
      remaining: earned ? null : distance.remaining,
      remainingCount: earned ? 0 : distance.remainingCount,
      progress: earned ? 1 : distance.progress,
    };
  });

  // Only the next two to aim at. A wall of eight locked tiles reads as failure.
  // Ordered by how soon they are winnable, then by a fixed priority so the
  // obvious first win leads instead of whichever code sorts first.
  const BADGE_ORDER = [
    "first_burst",
    "mission_first",
    "five_mastered",
    "streak_7",
    "perfect_week",
    "calibration_fixed",
    "missions_all",
    "programme_complete",
  ];
  const nextBadges = badgeCatalogue
    .filter((b) => !b.earned)
    .sort(
      (a, b) =>
        a.remainingCount - b.remainingCount ||
        BADGE_ORDER.indexOf(a.code) - BADGE_ORDER.indexOf(b.code),
    )
    .slice(0, 2);

  const programmeWorkingDaysTotal = programme?.length_days ?? 0;

  return {
    displayName,
    firstName,
    programmeId,
    programmeName: programme?.name ?? null,
    cohortWindowEnd: cohort ? asDate(cohort.window_end) : null,
    storeName,

    DailyChallengeDoneToday,
    nextBurstOn: DailyChallengeDoneToday ? addDays(today, 1) : null,

    dayOfProgramme,
    programmeWorkingDays: programmeWorkingDaysTotal,
    isFirstEver: (DailyChallengesCompleted ?? 0) === 0,

    streak: {
      current: (streakRow?.current as number) ?? 0,
      longest: (streakRow?.longest as number) ?? 0,
    },
    points: confirmedPoints,
    level,

    badges: (badgeRows ?? []).map((r) => {
      const b = r.badge as unknown as { name: string } | null;
      return {
        code: r.badge_code as string,
        name: b?.name ?? (r.badge_code as string),
        awardedAt: new Date(r.awarded_at as string),
      };
    }),
    nextBadges,
    badgeCatalogue,
    badgesEarned: earnedCodes.size,

    openMission,

    calibration: {
      measured: certainAttempts >= 30,
      wrongRate: certainAttempts === 0 ? null : certainWrong / certainAttempts,
      certainAttempts,
    },

    stages,

    totals: {
      DailyChallengesCompleted: DailyChallengesCompleted ?? 0,
      questionsAnswered: scoredSlots ?? 0,
      masteredItems: mastered ?? 0,
    },
  };
}

/** Working-day helper used by the home screen's next-DailyChallenge message. */
export function isTodayAWorkingDay(today: Date, workingDays: number[]): boolean {
  return isWorkingDay(today, workingDays);
}
