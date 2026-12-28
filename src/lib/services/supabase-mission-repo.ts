import "server-only";

import { addDays } from "../domain/calendar.ts";
import type { EvidenceType } from "../domain/missions.ts";
import { createServiceClient } from "../supabase/service.ts";
import type {
  LearnerMissionRecord,
  MissionRecord,
  MissionRepository,
  SubmissionSnapshot,
} from "./missions.ts";

type Db = ReturnType<typeof createServiceClient>;

function asDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function asDbDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/**
 * Supabase implementation of the mission repository.
 *
 * All reads use the service client because the caller has already established
 * which learner is asking; the routes check that once from the session.
 */
export class SupabaseMissionRepository implements MissionRepository {
  private db: Db;

  constructor(db: Db = createServiceClient()) {
    this.db = db;
  }

  async getPlanInputs(learnerId: string, programmeId?: string) {
    let query = this.db
      .from("enrolments")
      .select(
        `id, programme_id, calendar_days, cohort_id,
         programme:programmes!inner(length_days),
         cohort:cohorts!inner(start_date, window_end)`,
      )
      .eq("learner_id", learnerId)
      .in("status", ["active", "paused"])
      .order("enrolled_at", { ascending: false });
    if (programmeId) query = query.eq("programme_id", programmeId);
    const { data } = await query.limit(1).maybeSingle();

    if (!data) return null;

    const programme = data.programme as unknown as { length_days: number };
    const cohort = data.cohort as unknown as { start_date: string };

    // Coaching is only enabled where a DPA covers model processing (6.1).
    const { data: dpa } = await this.db
      .from("dpa_records")
      .select("covers_model_processing")
      .eq("org_id", (await this.learnerOrg(learnerId)) ?? "")
      .maybeSingle();

    return {
      programmeId: data.programme_id as string,
      lengthDays: programme.length_days,
      calendarDays: (data.calendar_days as number[]) ?? [1, 2, 3, 4, 5],
      startDate: asDate(cohort.start_date),
      enrolmentId: data.id as string,
      coachingAllowed: Boolean(dpa?.covers_model_processing),
    };
  }

  private async learnerOrg(learnerId: string): Promise<string | null> {
    const { data } = await this.db
      .from("learners")
      .select("org_id")
      .eq("id", learnerId)
      .maybeSingle();
    return (data?.org_id as string | undefined) ?? null;
  }

  async getProgrammeMissions(programmeId: string): Promise<MissionRecord[]> {
    const { data } = await this.db
      .from("missions")
      .select(
        "id, title, brief, why, done_criteria, evidence_type, caption_min_chars, suggested_minutes, coaching_enabled, window_hours",
      )
      .eq("programme_id", programmeId)
      .eq("status", "published")
      .order("id", { ascending: true });

    return (data ?? []).map((m) => ({
      id: m.id as string,
      title: m.title as string,
      brief: m.brief as string,
      why: m.why as string,
      doneCriteria: m.done_criteria as string,
      evidenceType: m.evidence_type as EvidenceType,
      captionMinChars: (m.caption_min_chars as number) ?? 60,
      suggestedMinutes: (m.suggested_minutes as number | null) ?? null,
      coachingEnabled: Boolean(m.coaching_enabled),
      windowHours: (m.window_hours as number) ?? 72,
    }));
  }

  async getLearnerMissions(learnerId: string): Promise<LearnerMissionRecord[]> {
    const { data } = await this.db
      .from("learner_missions")
      .select(
        `id, mission_id, opened_on, due_at, status, cycle,
         mission:missions!inner(id, title, brief, why, done_criteria, evidence_type, caption_min_chars, suggested_minutes, coaching_enabled, window_hours)`,
      )
      .eq("learner_id", learnerId)
      .order("opened_on", { ascending: true });

    return (data ?? []).map((row, index) => {
      const m = row.mission as unknown as Record<string, unknown>;
      return {
        rowId: row.id as string,
        missionId: row.mission_id as string,
        ordinal: index + 1,
        cycle: (row.cycle as number) ?? 1,
        openedAt: asDate(row.opened_on as string),
        dueAt: new Date(row.due_at as string),
        status: row.status as LearnerMissionRecord["status"],
        mission: {
          id: m.id as string,
          title: m.title as string,
          brief: m.brief as string,
          why: m.why as string,
          doneCriteria: m.done_criteria as string,
          evidenceType: m.evidence_type as EvidenceType,
          captionMinChars: (m.caption_min_chars as number) ?? 60,
          suggestedMinutes: (m.suggested_minutes as number | null) ?? null,
          coachingEnabled: Boolean(m.coaching_enabled),
          windowHours: (m.window_hours as number) ?? 72,
        },
      } satisfies LearnerMissionRecord;
    });
  }

  async getSubmission(
    learnerId: string,
    missionId: string,
    cycle: number,
  ): Promise<SubmissionSnapshot | null> {
    const { data } = await this.db
      .from("mission_submissions")
      .select("id, mission_id, status, submitted_at, review_due_at, caption, photo_path, reject_reason")
      .eq("learner_id", learnerId)
      .eq("mission_id", missionId)
      // Scoped to this run, so a previous cycle's evidence does not block a repeat.
      .eq("mission_cycle", cycle)
      .order("submitted_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!data) return null;
    return {
      id: data.id as string,
      missionId: data.mission_id as string,
      status: data.status as SubmissionSnapshot["status"],
      submittedAt: new Date(data.submitted_at as string),
      reviewDueAt: new Date(data.review_due_at as string),
      caption: (data.caption as string) ?? "",
      photoPath: (data.photo_path as string | null) ?? null,
      rejectReason: (data.reject_reason as string | null) ?? null,
    };
  }

  async createLearnerMission(args: {
    enrolmentId: string;
    learnerId: string;
    missionId: string;
    openedOn: Date;
    dueAt: Date;
    cycle: number;
  }): Promise<LearnerMissionRecord> {
    const { data, error } = await this.db
      .from("learner_missions")
      .insert({
        enrolment_id: args.enrolmentId,
        mission_id: args.missionId,
        learner_id: args.learnerId,
        opened_on: asDbDate(args.openedOn),
        due_at: args.dueAt.toISOString(),
        status: "open",
        cycle: args.cycle,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(`Could not open mission: ${error?.message ?? "unknown"}`);
    }

    // Re-read so the caller gets the joined mission body in one shape.
    const rows = await this.getLearnerMissions(args.learnerId);
    const created = rows.find((r) => r.rowId === (data.id as string));
    if (!created) {
      throw new Error("Mission was created but could not be read back");
    }
    return created;
  }

  async expireLearnerMission(rowId: string): Promise<void> {
    await this.db
      .from("learner_missions")
      .update({ status: "expired", closed_reason: "expired_by_next_mission" })
      .eq("id", rowId);
  }

  async createSubmission(args: {
    enrolmentId: string;
    learnerId: string;
    missionId: string;
    missionCycle: number;
    caption: string;
    photoPath: string | null;
    reviewDueAt: Date;
    flagged: boolean;
  }): Promise<SubmissionSnapshot> {
    const { data, error } = await this.db
      .from("mission_submissions")
      .insert({
        enrolment_id: args.enrolmentId,
        mission_id: args.missionId,
        learner_id: args.learnerId,
        mission_cycle: args.missionCycle,
        caption: args.caption,
        photo_path: args.photoPath,
        review_due_at: args.reviewDueAt.toISOString(),
        status: "submitted",
        review_flagged: args.flagged,
      })
      .select("id, mission_id, status, submitted_at, review_due_at, caption, photo_path, reject_reason")
      .single();

    if (error || !data) {
      throw new Error(`Could not save submission: ${error?.message ?? "unknown"}`);
    }

    return {
      id: data.id as string,
      missionId: data.mission_id as string,
      status: data.status as SubmissionSnapshot["status"],
      submittedAt: new Date(data.submitted_at as string),
      reviewDueAt: new Date(data.review_due_at as string),
      caption: (data.caption as string) ?? "",
      photoPath: (data.photo_path as string | null) ?? null,
      rejectReason: (data.reject_reason as string | null) ?? null,
    };
  }

  async markMissionSubmitted(rowId: string): Promise<void> {
    await this.db
      .from("learner_missions")
      .update({ status: "submitted", closed_reason: "submitted" })
      .eq("id", rowId);
  }

  /**
   * Auto accept every submission past its review deadline, 6.7 step 4.
   * The status is its own value, never `reviewed`, so reporting cannot confuse
   * the two (2, 5.1.7).
   */
  async autoAcceptOverdue(now: Date): Promise<number> {
    const { data } = await this.db
      .from("mission_submissions")
      .update({ status: "auto_accepted" })
      .eq("status", "submitted")
      .lte("review_due_at", now.toISOString())
      .select("id");
    return data?.length ?? 0;
  }
}

/** Kept for the nightly job, which needs the same date helper. */
export { addDays };