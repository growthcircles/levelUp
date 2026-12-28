/**
 * A SQL-backed mission repository, for integration tests only.
 *
 * Speaks the same schema as production through raw SQL. Proves the mission
 * service and the mission tables agree: the plan opens on time, the old mission
 * expires, submissions land with their review deadlines, and auto accept only
 * ever writes `auto_accepted`.
 */

import type { EvidenceType } from "../domain/missions.ts";
import type {
  LearnerMissionRecord,
  MissionRecord,
  MissionRepository,
  SubmissionSnapshot,
} from "../services/missions.ts";
import type { TestDb } from "./harness.ts";

function asDate(value: unknown): Date {
  if (value instanceof Date) {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }
  return new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`);
}

function asTimestamp(value: unknown): Date {
  if (value instanceof Date) return value;
  return new Date(String(value));
}

function missionFromRow(row: Record<string, unknown>): MissionRecord {
  return {
    id: row.id as string,
    title: row.title as string,
    brief: row.brief as string,
    why: row.why as string,
    doneCriteria: row.done_criteria as string,
    evidenceType: row.evidence_type as EvidenceType,
    captionMinChars: (row.caption_min_chars as number) ?? 60,
    suggestedMinutes: (row.suggested_minutes as number | null) ?? null,
    coachingEnabled: Boolean(row.coaching_enabled),
    windowHours: (row.window_hours as number) ?? 72,
  };
}

export function createSqlMissionRepository(t: TestDb): MissionRepository {
  const repo: MissionRepository = {
    async getPlanInputs(learnerId, programmeId) {
      const rows = await t.sql<Record<string, unknown>>(
        `select e.id as enrolment_id, e.programme_id, e.calendar_days,
                c.mode, c.start_date, c.window_end,
                p.length_days,
                d.covers_model_processing
         from enrolments e
         join cohorts c on c.id = e.cohort_id
         join programmes p on p.id = e.programme_id
         left join dpa_records d on d.org_id = c.org_id and d.covers_model_processing = true
         where e.learner_id = $1 and e.status in ('active','paused')
           and ($2::uuid is null or e.programme_id = $2)
         order by e.enrolled_at desc
         limit 1`,
        [learnerId, programmeId ?? null],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        programmeId: row.programme_id as string,
        lengthDays: row.length_days as number,
        calendarDays: (row.calendar_days as number[]) ?? [1, 2, 3, 4, 5],
        startDate: asDate(row.start_date),
        enrolmentId: row.enrolment_id as string,
        coachingAllowed: Boolean(row.covers_model_processing),
      };
    },

    async getProgrammeMissions(programmeId) {
      const rows = await t.sql<Record<string, unknown>>(
        `select id, title, brief, why, done_criteria, evidence_type,
                caption_min_chars, suggested_minutes, coaching_enabled, window_hours
         from missions where programme_id = $1 and status = 'published'
         order by sort_order, id`,
        [programmeId],
      );
      return rows.map(missionFromRow);
    },

    async getLearnerMissions(learnerId) {
      const rows = await t.sql<Record<string, unknown>>(
        `select lm.id as row_id, lm.mission_id, lm.opened_on, lm.due_at, lm.status, lm.cycle,
                m.id, m.title, m.brief, m.why, m.done_criteria, m.evidence_type,
                m.caption_min_chars, m.suggested_minutes, m.coaching_enabled, m.window_hours
         from learner_missions lm
         join missions m on m.id = lm.mission_id
         where lm.learner_id = $1
         order by lm.opened_on, lm.cycle`,
        [learnerId],
      );
      return rows.map((row, index) => ({
        rowId: row.row_id as string,
        missionId: row.mission_id as string,
        ordinal: index + 1,
        cycle: (row.cycle as number) ?? 1,
        openedAt: asDate(row.opened_on),
        dueAt: asTimestamp(row.due_at),
        status: row.status as LearnerMissionRecord["status"],
        mission: missionFromRow(row),
      })) satisfies LearnerMissionRecord[];
    },

    async getSubmission(learnerId, missionId, cycle) {
      const rows = await t.sql<Record<string, unknown>>(
        `select id, mission_id, status, submitted_at, review_due_at, caption, photo_path, reject_reason
         from mission_submissions
         where learner_id = $1 and mission_id = $2 and mission_cycle = $3
         order by submitted_at desc
         limit 1`,
        [learnerId, missionId, cycle],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        id: row.id as string,
        missionId: row.mission_id as string,
        status: row.status as SubmissionSnapshot["status"],
        submittedAt: asTimestamp(row.submitted_at),
        reviewDueAt: asTimestamp(row.review_due_at),
        caption: (row.caption as string) ?? "",
        photoPath: (row.photo_path as string | null) ?? null,
        rejectReason: (row.reject_reason as string | null) ?? null,
      };
    },

    async createLearnerMission(args) {
      const rows = await t.sql<{ row_id: string }>(
        `insert into learner_missions
           (enrolment_id, mission_id, learner_id, opened_on, due_at, status, cycle)
         values ($1, $2, $3, $4, $5, 'open', $6)
         returning id as row_id`,
        [
          args.enrolmentId,
          args.missionId,
          args.learnerId,
          args.openedOn.toISOString().slice(0, 10),
          args.dueAt.toISOString(),
          args.cycle,
        ],
      );
      const rowId = rows[0]!.row_id;
      const created = (await repo.getLearnerMissions(args.learnerId)).find(
        (r) => r.rowId === rowId,
      );
      if (!created) throw new Error("Mission opened but could not be read back");
      return created;
    },

    async expireLearnerMission(rowId) {
      await t.sql(
        `update learner_missions
         set status = 'expired', closed_reason = 'expired_by_next_mission'
         where id = $1 and status = 'open'`,
        [rowId],
      );
    },

    async createSubmission(args) {
      const rows = await t.sql<Record<string, unknown>>(
        `insert into mission_submissions
           (enrolment_id, mission_id, learner_id, mission_cycle, caption, photo_path, review_due_at, status, review_flagged)
         values ($1, $2, $3, $4, $5, $6, $7, 'submitted', $8)
         returning id, mission_id, status, submitted_at, review_due_at, caption, photo_path, reject_reason`,
        [
          args.enrolmentId,
          args.missionId,
          args.learnerId,
          args.missionCycle,
          args.caption,
          args.photoPath,
          args.reviewDueAt.toISOString(),
          args.flagged,
        ],
      );
      const row = rows[0]!;
      return {
        id: row.id as string,
        missionId: row.mission_id as string,
        status: "submitted",
        submittedAt: asTimestamp(row.submitted_at),
        reviewDueAt: asTimestamp(row.review_due_at),
        caption: (row.caption as string) ?? "",
        photoPath: (row.photo_path as string | null) ?? null,
        rejectReason: null,
      } satisfies SubmissionSnapshot;
    },

    async markMissionSubmitted(rowId) {
      await t.sql(
        `update learner_missions set status = 'submitted', closed_reason = 'submitted'
         where id = $1`,
        [rowId],
      );
    },

    async autoAcceptOverdue(now) {
      const rows = await t.sql<{ id: string }>(
        `update mission_submissions
         set status = 'auto_accepted'
         where status = 'submitted' and review_due_at <= $1
         returning id`,
        [now.toISOString()],
      );
      return rows.length;
    },
  };
  return repo;
}

/** Seed missions for a programme, matching the ten day rhythm in 5.5.11. */
export async function seedMissions(
  t: TestDb,
  programmeId: string,
  topicIds: string[],
  count = 3,
): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const rows = await t.sql<{ id: string }>(
      `insert into missions
         (programme_id, topic_id, title, brief, why, done_criteria, evidence_type, status, sort_order)
       values ($1, $2, $3, $4, $5, $6, 'text_only', 'published', $7)
       returning id`,
      [
        programmeId,
        topicIds[i % topicIds.length],
        `Mission ${i + 1}`,
        `Write up the shelf check for mission ${i + 1}.`,
        "It is what the job is.",
        "The write up is at least 60 characters.",
        i,
      ],
    );
    ids.push(rows[0]!.id);
  }
  return ids;
}
