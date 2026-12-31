import "server-only";

import { weekStartOf } from "../domain/calendar.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * Weekly check-in reflections (LevelUp Onboard), stored in `reflections`.
 *
 * One reflection per learner, enrolment and local week — the unique key the
 * table has carried since the foundation migration. The week is the Monday of
 * the learner's current local week.
 */
export interface WeeklyCheckIn {
  /** The Monday of the local week, YYYY-MM-DD. */
  weekStart: string;
  /** The saved reflection, or null when this week has none yet. */
  body: string | null;
}

export const MAX_REFLECTION_LENGTH = 1000;

/** Monday of the organisation week, as a date string. */
function weekStartIso(today: Date): string {
  return weekStartOf(today, 1).toISOString().slice(0, 10);
}

async function enrolmentFor(
  db: Db,
  learnerId: string,
  programmeId: string,
): Promise<string | null> {
  const { data } = await db
    .from("enrolments")
    .select("id")
    .eq("learner_id", learnerId)
    .eq("programme_id", programmeId)
    .in("status", ["active", "paused"])
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** This week's check-in for the learner on one programme, or null when not enrolled. */
export async function loadWeeklyCheckIn(
  learnerId: string,
  programmeId: string,
  today: Date,
  db: Db = createServiceClient(),
): Promise<WeeklyCheckIn | null> {
  const enrolmentId = await enrolmentFor(db, learnerId, programmeId);
  if (!enrolmentId) return null;
  const weekStart = weekStartIso(today);
  const { data } = await db
    .from("reflections")
    .select("body")
    .eq("learner_id", learnerId)
    .eq("enrolment_id", enrolmentId)
    .eq("local_week", weekStart)
    .maybeSingle();
  return { weekStart, body: (data?.body as string | null | undefined) ?? null };
}

export type ReflectionSaveResult = { ok: true } | { ok: false; error: string };

/** Save (or replace) this week's check-in. */
export async function saveWeeklyReflection(
  db: Db,
  args: { learnerId: string; programmeId: string; today: Date; body: string },
): Promise<ReflectionSaveResult> {
  const body = args.body.trim();
  if (body.length === 0) {
    return { ok: false, error: "Write a few lines before saving." };
  }
  if (body.length > MAX_REFLECTION_LENGTH) {
    return {
      ok: false,
      error: `Keep your check-in under ${MAX_REFLECTION_LENGTH} characters.`,
    };
  }

  const enrolmentId = await enrolmentFor(db, args.learnerId, args.programmeId);
  if (!enrolmentId) {
    return { ok: false, error: "You are not enrolled on this course." };
  }

  const weekStart = weekStartIso(args.today);
  const { error } = await db.from("reflections").upsert(
    {
      learner_id: args.learnerId,
      enrolment_id: enrolmentId,
      local_week: weekStart,
      body,
    },
    { onConflict: "learner_id,enrolment_id,local_week" },
  );
  if (error) {
    console.error("save weekly reflection failed", error.message);
    return { ok: false, error: "Could not save. Try again." };
  }
  return { ok: true };
}
