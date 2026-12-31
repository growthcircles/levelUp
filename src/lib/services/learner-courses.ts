import "server-only";

import { addDays, isWorkingDay } from "../domain/calendar.ts";
import { modeFromCohort, type CourseMode } from "../domain/course-mode.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * The learner's courses, one card per programme they are enrolled on.
 *
 * The home screen is a course picker now, not a single-programme day view. So this
 * service lists every open enrolment with the state a card needs: where the
 * learner is in the programme, whether today's DailyChallenge is done, and whether a
 * mission is open. Tapping a card opens /courses/[id]/welcome, the course
 * introduction, which then leads into the DailyChallenge.
 */

export interface CourseCard {
  programmeId: string;
  programmeName: string;
  /** What the course is about, shown on the overview for an unstarted course. */
  description: string;
  /**
   * True once the learner has answered anything in this programme. Decides
   * between the day view and the welcome overview.
   */
  started: boolean;
  /** Position in the programme, for "Day 4 of 10". */
  dayOfProgramme: number;
  programmeWorkingDays: number;
  DailyChallengeDoneToday: boolean;
  openMission: {
    title: string;
    dueAt: Date;
    ordinal: number;
    total: number;
  } | null;
  /** Cohort window for this course, used to tell whether it is still running. */
  windowStart: Date | null;
  cohortWindowEnd: Date | null;
  /** LevelUp Forward or LevelUP Rewind mode of this course. Defaults to Forward. */
  mode: CourseMode;
}

export interface LearnerCourses {
  displayName: string;
  firstName: string;
  storeName: string | null;
  courses: CourseCard[];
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

export async function listLearnerCourses(
  learnerId: string,
  today: Date,
  db: Db = createServiceClient(),
): Promise<LearnerCourses | null> {
  const todayKey = today.toISOString().slice(0, 10);

  const [learnerResult, enrolmentResult, todayBurstResult] = await Promise.all([
    db
      .from("learners")
      .select("id, full_name, display_name, released_at, primary_location_id")
      .eq("id", learnerId)
      .maybeSingle(),
    db
      .from("enrolments")
      .select(
        `id, programme_id, cohort_id, calendar_days, expected_days, enrolled_at,
         programme:programmes(name, description, length_days),
         cohort:cohorts(window_end, start_date, mode)`,
      )
      .eq("learner_id", learnerId)
      .in("status", ["active", "paused"])
      .order("enrolled_at", { ascending: false }),
    db
      .from("DailyChallenges")
      .select("id, status, programme_id")
      .eq("learner_id", learnerId)
      .eq("local_date", todayKey),
  ]);

  const learner = learnerResult.data;
  if (!learner) return null;
  if (learner.released_at) return null;

  const displayName =
    (learner.display_name as string) ?? (learner.full_name as string) ?? "there";
  const firstName = displayName.split(" ")[0] ?? displayName;

  const enrolments = enrolmentResult.data ?? [];
  const todayBursts = todayBurstResult.data ?? [];

  // One location query for the whole grid.
  const locationResult = learner.primary_location_id
    ? await db
        .from("locations")
        .select("name")
        .eq("id", learner.primary_location_id as string)
        .maybeSingle()
    : { data: null };
  const storeName = (locationResult.data?.name as string) ?? null;

  const programmeIds = [...new Set(enrolments.map((e) => e.programme_id as string))];

  // Missions per programme: the open rows joined to their programme, and the
  // published total per programme, in two parallel rounds.
  const [openMissionsResult, totalsResults] = await Promise.all([
    db
      .from("learner_missions")
      .select(
        `id, due_at, status, opened_on,
         mission:missions(title, programme_id)`,
      )
      .eq("learner_id", learnerId)
      .in("status", ["open", "submitted", "reviewed", "expired", "rejected"])
      .order("opened_on", { ascending: true }),
    Promise.all(
      programmeIds.map((programmeId) =>
        db
          .from("missions")
          .select("id", { count: "exact", head: true })
          .eq("programme_id", programmeId)
          .eq("status", "published"),
      ),
    ),
  ]);

  const missionRows = openMissionsResult.data ?? [];
  const missionsPerProgramme = new Map<string, number>();
  programmeIds.forEach((programmeId, index) => {
    missionsPerProgramme.set(programmeId, totalsResults[index]?.count ?? 0);
  });

  // Which programmes the learner has actually answered anything in. This decides
  // between the day view (started) and the welcome overview (not started).
  const startedSet = new Set<string>();
  if (programmeIds.length > 0) {
    const [attemptsResult, triesResult, showsResult, reflectionsResult] =
      await Promise.all([
        db
          .from("attempts")
          .select("question:questions!inner(programme_id)")
          .eq("learner_id", learnerId)
          .in("question.programme_id", programmeIds)
          .limit(500),
        db
          .from("try_submissions")
          .select("activity:activities(programme_id)")
          .eq("learner_id", learnerId)
          .limit(500),
        db
          .from("show_submissions")
          .select("activity:activities(programme_id)")
          .eq("learner_id", learnerId)
          .limit(500),
        db
          .from("reflections")
          .select("enrolment:enrolments(programme_id)")
          .eq("learner_id", learnerId)
          .limit(500),
      ]);
    for (const row of attemptsResult.data ?? []) {
      const programmeId = (row.question as unknown as { programme_id?: string })
        ?.programme_id;
      if (programmeId) startedSet.add(programmeId);
    }
    // Engagement without questions (LevelUp Onboard): a completed task or a
    // check-in counts as started too.
    for (const row of [
      ...(triesResult.data ?? []),
      ...(showsResult.data ?? []),
    ]) {
      const programmeId = (row.activity as unknown as { programme_id?: string })
        ?.programme_id;
      if (programmeId) startedSet.add(programmeId);
    }
    for (const row of reflectionsResult.data ?? []) {
      const programmeId = (row.enrolment as unknown as { programme_id?: string })
        ?.programme_id;
      if (programmeId) startedSet.add(programmeId);
    }
  }

  const courses: CourseCard[] = enrolments.map((enrolment) => {
    const programme = enrolment.programme as unknown as {
      name: string;
      description: string;
      length_days: number;
    } | null;
    const cohort = enrolment.cohort as unknown as {
      window_end: string;
      start_date: string;
    } | null;
    const programmeId = enrolment.programme_id as string;
    const cohortMode = (cohort as unknown as { mode?: string } | null)?.mode;
    const courseMode = modeFromCohort(cohortMode ?? "standalone");

    const workingDays = (enrolment.calendar_days as number[]) ?? [1, 2, 3, 4, 5];
    const start = cohort ? asDate(cohort.start_date) : today;
    const dayOfProgramme = Math.max(
      1,
      workingDaysBetween(start, today, workingDays),
    );
    const programmeWorkingDays = programme?.length_days ?? 0;

    // The open mission for this programme, if any.
    const programmeRows = missionRows.filter(
      (r) =>
        r.status === "open" &&
        (r.mission as unknown as { programme_id?: string })?.programme_id ===
          programmeId,
    );
    const latestOpen = programmeRows.at(-1);
    const openMission = latestOpen
      ? {
          title:
            ((latestOpen.mission as unknown as { title: string }).title) ?? "",
          dueAt: new Date(latestOpen.due_at as string),
          ordinal: programmeRows.length,
          total: missionsPerProgramme.get(programmeId) ?? programmeRows.length,
        }
      : null;

    return {
      programmeId,
      programmeName: programme?.name ?? "Programme",
      description: programme?.description ?? "",
      started: startedSet.has(programmeId),
      dayOfProgramme,
      programmeWorkingDays,
      DailyChallengeDoneToday: todayBursts.some(
        (b) =>
          (b.programme_id as string) === programmeId &&
          b.status === "completed",
      ),
      openMission,
      windowStart: cohort ? asDate(cohort.start_date) : null,
      cohortWindowEnd: cohort ? asDate(cohort.window_end) : null,
      mode: courseMode,
    };
  });

  return {
    displayName,
    firstName,
    storeName,
    courses,
  };
}
