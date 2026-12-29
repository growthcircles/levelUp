/**
 * A SQL-backed DailyChallenge repository, for integration tests only.
 *
 * Production uses Supabase over HTTP. This implementation speaks the same
 * schema through raw SQL, which lets the service layer be tested against a real
 * Postgres. The point is to prove the service and the schema agree: the queries
 * match the columns, the constraints actually fire, and the whole DailyChallenge
 * lifecycle works end to end.
 */

import type { DailyChallengeCandidate, Confidence, QuestionState } from "../domain/types.ts";
import { addDays } from "../domain/calendar.ts";
import type {
  AttemptSnapshot,
  DailyChallengeRepository,
  DailyChallengeRow,
  EnrolmentContext,
  QuestionForGrading,
  QuestionPresentation,
  StoredBurstItem,
} from "../services/ports.ts";
import type { QuestionType, QuestionBody, QuestionAnswer } from "../domain/question-types.ts";
import type { TestDb } from "./harness.ts";

/**
 * Parse a date or timestamp column into a UTC-midnight Date.
 *
 * The Postgres driver returns `date` columns as Date objects and some as
 * strings, depending on the build. Handling both is not defensive coding: the
 * window check compares exact instants, and an Invalid Date silently fails every
 * comparison, which surfaced as "no access" for a learner who had access.
 */
function asDate(value: unknown): Date {
  if (value instanceof Date) {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }
  const text = String(value ?? "").slice(0, 10);
  const parsed = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Unparseable date from the database: ${String(value)}`);
  }
  return parsed;
}

function asDbDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function correctAnswerFor(type: QuestionType, row: Record<string, unknown>): QuestionAnswer {
  // Migration 0011 stores the type specific answer in the `answer` jsonb column
  // (`{correctIndex}` for single choice, `{correctIndices}` for multi, and so on).
  // A trigger keeps it in step with the legacy columns. Read it first: the old
  // per-type columns the code once expected (`correct_indices`, `correct_values`,
  // `correct_order`, `correct_bucket_by_item`) were never part of the schema.
  const stored = row.answer;
  if (stored && typeof stored === "object") return stored as QuestionAnswer;
  // A legacy single choice row keeps its answer in `correct_index`.
  if (type === "single_choice") {
    return { correctIndex: row.correct_index as number };
  }
  return { correctIndices: [] };
}

export function createSqlBurstRepository(t: TestDb): DailyChallengeRepository {
  return {
    async getEnrolments(learnerId) {
      const rows = await t.sql<Record<string, unknown>>(
        `select e.id as enrolment_id, e.cohort_id, e.programme_id, e.calendar_days,
                c.mode, c.window_start, c.window_end,
                p.interval_profile, p.probe_gap_days, p."DailyChallenge_size"
         from enrolments e
         join cohorts c on c.id = e.cohort_id
         join programmes p on p.id = e.programme_id
         where e.learner_id = $1 and e.status in ('active','paused')`,
        [learnerId],
      );
      return rows.map((r) => ({
        enrolmentId: r.enrolment_id as string,
        cohortId: r.cohort_id as string,
        programmeId: r.programme_id as string,
        mode: r.mode as "reinforcement" | "standalone",
        intervalProfile: r.interval_profile as EnrolmentContext["intervalProfile"],
        probeGapDays: r.probe_gap_days as number,
        DailyChallengeSize: r.DailyChallenge_size as number,
        calendarDays: (r.calendar_days as number[]) ?? [1, 2, 3, 4, 5],
        windowStart: asDate(r.window_start as string),
        windowEnd: asDate(r.window_end as string),
      }));
    },

    async getCandidates(learnerId, enrolmentIds) {
      const rows = await t.sql<Record<string, unknown>>(
        `select q.id, q.topic_id, q.programme_id, q.difficulty, q.teach_first, q.question_type
         from questions q
         join enrolments e on e.programme_id = q.programme_id
         where e.learner_id = $1
           and e.id = any($2::uuid[])
           and q.status = 'published'
           and q.is_assessment = false
           and e.status in ('active','paused')`,
        [learnerId, enrolmentIds],
      );

      const states = await t.sql<Record<string, unknown>>(
        `select * from question_states where learner_id = $1`,
        [learnerId],
      );
      const byQuestion = new Map<string, QuestionState>();
      for (const s of states) {
        byQuestion.set(s.question_id as string, {
          questionId: s.question_id as string,
          rung: s.rung as number,
          correctsSincePromotion: s.corrects_since_promotion as number,
          dueDate: asDate(s.due_date as string),
          lastSeenOn: s.last_seen_on ? asDate(s.last_seen_on as string) : null,
          timesSeen: s.times_seen as number,
          timesCorrect: s.times_correct as number,
          firstCorrect: (s.first_correct as boolean | null) ?? null,
          probeGapSeen: (s.probe_gap_seen as number) ?? 0,
        });
      }

      return rows.map((q) => ({
        question: {
          id: q.id as string,
          topicId: q.topic_id as string,
          programmeId: q.programme_id as string,
          difficulty: q.difficulty as 1 | 2 | 3,
          teachFirst: Boolean(q.teach_first),
          questionType: (q.question_type as string | null) ?? undefined,
        },
        state: byQuestion.get(q.id as string) ?? null,
        topicAccuracy: null,
        recentAccuracy: null,
        boosted: false,
      })) satisfies DailyChallengeCandidate[];
    },

    async countTopics(programmeIds) {
      const rows = await t.sql<{ n: number }>(
        `select count(*)::int as n from topics where programme_id = any($1::uuid[])`,
        [programmeIds],
      );
      return rows[0]?.n ?? 0;
    },

    async findBurst(learnerId, localDate, programmeId) {
      const rows = programmeId
        ? await t.sql<Record<string, unknown>>(
            `select id, learner_id, local_date, programme_id, is_baseline, status, cohort_ids
             from "DailyChallenges"
             where learner_id = $1 and local_date = $2 and programme_id = $3`,
            [learnerId, asDbDate(localDate), programmeId],
          )
        : await t.sql<Record<string, unknown>>(
            `select id, learner_id, local_date, programme_id, is_baseline, status, cohort_ids
             from "DailyChallenges" where learner_id = $1 and local_date = $2`,
            [learnerId, asDbDate(localDate)],
          );
      const row = rows[0];
      if (!row) return null;
      return {
        id: row.id as string,
        learnerId: row.learner_id as string,
        localDate: asDate(row.local_date as string),
        programmeId: (row.programme_id as string | null) ?? null,
        isBaseline: Boolean(row.is_baseline),
        status: row.status as DailyChallengeRow["status"],
        cohortIds: (row.cohort_ids as string[]) ?? [],
      };
    },

    async findBurstById(DailyChallengeId) {
      const rows = await t.sql<Record<string, unknown>>(
        `select id, learner_id, local_date, programme_id, is_baseline, status, cohort_ids
         from "DailyChallenges" where id = $1`,
        [DailyChallengeId],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        id: row.id as string,
        learnerId: row.learner_id as string,
        localDate: asDate(row.local_date as string),
        programmeId: (row.programme_id as string | null) ?? null,
        isBaseline: Boolean(row.is_baseline),
        status: row.status as DailyChallengeRow["status"],
        cohortIds: (row.cohort_ids as string[]) ?? [],
      };
    },

    async getBurstItems(DailyChallengeId) {
      const rows = await t.sql<Record<string, unknown>>(
        `select question_id, position, is_probe, is_repeat, option_order, cohort_id
         from "DailyChallenge_items" where "DailyChallenge_id" = $1 order by position`,
        [DailyChallengeId],
      );
      return rows.map((r) => ({
        questionId: r.question_id as string,
        position: r.position as number,
        isProbe: Boolean(r.is_probe),
        isRepeat: Boolean(r.is_repeat),
        optionOrder: (r.option_order as number[]) ?? [],
        cohortId: (r.cohort_id as string | null) ?? null,
      })) satisfies StoredBurstItem[];
    },

    async createBurst(args) {
      const rows = await t.sql<Record<string, unknown>>(
        `insert into "DailyChallenges" (learner_id, local_date, programme_id, is_baseline, cohort_ids, status)
         values ($1, $2, $3, $4, $5::uuid[], 'open')
         returning id, learner_id, local_date, programme_id, is_baseline, status, cohort_ids`,
        [
          args.learnerId,
          asDbDate(args.localDate),
          args.programmeId ?? null,
          args.isBaseline,
          args.cohortIds,
        ],
      );
      const row = rows[0]!;
      return {
        id: row.id as string,
        learnerId: row.learner_id as string,
        localDate: asDate(row.local_date as string),
        programmeId: (row.programme_id as string | null) ?? null,
        isBaseline: Boolean(row.is_baseline),
        status: "open",
        cohortIds: args.cohortIds,
      };
    },

    async saveItems(DailyChallengeId, items) {
      for (const item of items) {
        await t.sql(
          `insert into "DailyChallenge_items" ("DailyChallenge_id", question_id, position, is_probe, is_repeat, option_order, cohort_id)
           values ($1, $2, $3, $4, $5, $6::int[], $7)`,
          [
            DailyChallengeId,
            item.questionId,
            item.position,
            item.isProbe,
            item.isRepeat ?? false,
            item.optionOrder,
            item.cohortId,
          ],
        );
      }
    },

    async getPresentations(ids) {
      const rows = await t.sql<Record<string, unknown>>(
        `select id, programme_id, stem, teach_first, card_id, question_type, body
         from questions where id = any($1::uuid[])`,
        [ids],
      );
      return rows.map((q) => ({
        id: q.id as string,
        programmeId: q.programme_id as string,
        stem: q.stem as string,
        teachFirst: Boolean(q.teach_first),
        cardId: (q.card_id as string | null) ?? null,
        questionType: (q.question_type as QuestionType) ?? "single_choice",
        body: q.body as QuestionBody,
      })) satisfies QuestionPresentation[];
    },

    async getQuestionsForGrading(ids) {
      const rows = await t.sql<Record<string, unknown>>(
        `select id, question_type, answer, correct_index, explanation, feedback_correct, feedback_incorrect, teachback, body
         from questions where id = any($1::uuid[])`,
        [ids],
      );
      return rows.map((q) => {
        const questionType = (q.question_type as QuestionType) ?? "single_choice";
        return {
          id: q.id as string,
          questionType,
          correctAnswer: correctAnswerFor(questionType, q),
          explanation: (q.explanation as string) ?? "",
          feedbackCorrect: (q.feedback_correct as string | null) ?? null,
          feedbackIncorrect: (q.feedback_incorrect as string | null) ?? null,
          teachback: (q.teachback as string | null) ?? null,
          body: q.body as QuestionBody,
        };
      }) satisfies QuestionForGrading[];
    },

    async getQuestionState(learnerId, questionId) {
      const rows = await t.sql<Record<string, unknown>>(
        `select * from question_states where learner_id = $1 and question_id = $2`,
        [learnerId, questionId],
      );
      const s = rows[0];
      if (!s) return null;
      return {
        questionId: s.question_id as string,
        rung: s.rung as number,
        correctsSincePromotion: s.corrects_since_promotion as number,
        dueDate: asDate(s.due_date as string),
        lastSeenOn: s.last_seen_on ? asDate(s.last_seen_on as string) : null,
        timesSeen: s.times_seen as number,
        timesCorrect: s.times_correct as number,
        firstCorrect: (s.first_correct as boolean | null) ?? null,
        probeGapSeen: (s.probe_gap_seen as number) ?? 0,
      };
    },

    async hasAttempt(DailyChallengeId, questionId) {
      const rows = await t.sql(
        `select 1 from attempts where "DailyChallenge_id" = $1 and question_id = $2`,
        [DailyChallengeId, questionId],
      );
      return rows.length > 0;
    },

    async getAttempt(DailyChallengeId: string, questionId: string): Promise<AttemptSnapshot | null> {
      const rows = await t.sql<{ answered_index: number; correct: boolean }>(
        `select answered_index, correct from attempts
          where "DailyChallenge_id" = $1 and question_id = $2`,
        [DailyChallengeId, questionId],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        response: { index: row.answered_index },
        correct: Boolean(row.correct),
      };
    },

    async getAnsweredItems(
      DailyChallengeId: string,
    ): Promise<Record<string, { correct: boolean; confidence: Confidence }>> {
      const rows = await t.sql<{
        question_id: string;
        correct: boolean;
        confidence: Confidence;
      }>(
        `select question_id, correct, confidence from attempts
          where "DailyChallenge_id" = $1`,
        [DailyChallengeId],
      );
      const out: Record<string, { correct: boolean; confidence: Confidence }> = {};
      for (const row of rows) {
        out[row.question_id] = { correct: Boolean(row.correct), confidence: row.confidence };
      }
      return out;
    },

    async getWrongAnswersByConfidence(learnerId: string): Promise<string[]> {
      // Only a wrong answer rated "certain" (Very sure) enters the repeat pool,
      // and only while it is the learner's latest attempt on that question.
      const rows = await t.sql<{
        question_id: string;
        correct: boolean;
        confidence: string;
      }>(
        `select distinct on (question_id) question_id, correct, confidence
          from attempts
          where learner_id = $1
          order by question_id, created_at desc`,
        [learnerId],
      );
      return rows
        .filter((r) => r.correct === false && r.confidence === "certain")
        .map((r) => r.question_id);
    },

    async saveAttempt(args) {
      await t.sql(
        `insert into attempts
           (learner_id, "DailyChallenge_id", question_id, confidence, answered_index, correct,
            card_shown, is_probe, is_taught_exposure, is_practice, is_baseline,
            rung_before, rung_after)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          args.learnerId,
          args.DailyChallengeId,
          args.questionId,
          args.confidence,
          args.response.index ?? 0,
          args.correct,
          args.cardShown,
          args.isProbe,
          args.isTaughtExposure,
          args.isPractice,
          args.isBaseline,
          args.rungBefore,
          args.rungAfter,
        ],
      );
    },

    async saveQuestionState(learnerId, state) {
      await t.sql(
        `insert into question_states
           (learner_id, question_id, rung, corrects_since_promotion, due_date,
            last_seen_on, times_seen, times_correct, first_correct, probe_gap_seen)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         on conflict (learner_id, question_id) do update set
           rung = excluded.rung,
           corrects_since_promotion = excluded.corrects_since_promotion,
           due_date = excluded.due_date,
           last_seen_on = excluded.last_seen_on,
           times_seen = excluded.times_seen,
           times_correct = excluded.times_correct,
           first_correct = excluded.first_correct,
           probe_gap_seen = excluded.probe_gap_seen`,
        [
          learnerId,
          state.questionId,
          state.rung,
          state.correctsSincePromotion,
          asDbDate(state.dueDate),
          state.lastSeenOn ? asDbDate(state.lastSeenOn) : null,
          state.timesSeen,
          state.timesCorrect,
          state.firstCorrect,
          state.probeGapSeen,
        ],
      );
    },

    async completeBurst(DailyChallengeId, score, durationMs) {
      await t.sql(
        `update "DailyChallenges" set status = 'completed', completed_at = now(), score = $2, duration_ms = $3
         where id = $1`,
        [DailyChallengeId, score, durationMs],
      );

      const rows = await t.sql<{ learner_id: string; local_date: string }>(
        `select learner_id, local_date from "DailyChallenges" where id = $1`,
        [DailyChallengeId],
      );
      const row = rows[0];
      if (!row) return;

      // The lesson the schema taught us: a DailyChallenge completes, so the streak for
      // that day advances. Kept here so the integration test can assert it.
      await t.sql(
        `insert into streaks (learner_id, programme_id, current, longest, last_active_on)
         select e.learner_id, e.programme_id, 1, 1, $1::date
         from enrolments e
         join "DailyChallenges" b on b.id = $2
         where e.learner_id = b.learner_id and e.status = 'active'
         limit 1
         on conflict (learner_id, programme_id) do update set
           current = streaks.current + 1,
           longest = greatest(streaks.longest, streaks.current + 1),
           last_active_on = excluded.last_active_on`,
        [row.local_date, DailyChallengeId],
      );
    },

    async hasCompletedAnyBurst(learnerId) {
      const rows = await t.sql(
        `select 1 from "DailyChallenges" where learner_id = $1 and status = 'completed' limit 1`,
        [learnerId],
      );
      return rows.length > 0;
    },
  };
}

/** Seed helper shared by the integration tests. */
export async function seedProgramme(
  t: TestDb,
  args: {
    orgName?: string;
    DailyChallengeSize?: number;
    questionCount?: number;
    topicCount?: number;
    mode?: "reinforcement" | "standalone";
  } = {},
): Promise<{
  orgId: string;
  programmeId: string;
  cohortId: string;
  topicIds: string[];
  questionIds: string[];
}> {
  const DailyChallengeSize = args.DailyChallengeSize ?? 4;
  const questionCount = args.questionCount ?? 12;
  const topicCount = args.topicCount ?? 4;
  const mode = args.mode ?? "reinforcement";

  const [org] = await t.sql<{ id: string }>(
    `insert into organisations (name, contract_start, contract_end)
     values ($1, '2026-01-01', '2027-01-01') returning id`,
    [args.orgName ?? `Org ${Math.random().toString(36).slice(2, 8)}`],
  );
  const [programme] = await t.sql<{ id: string }>(
    `insert into programmes (name, "DailyChallenge_size", length_days, max_missions, status)
     values ('Integration programme', $1, 10, 3, 'published') returning id`,
    [DailyChallengeSize],
  );

  const topicIds: string[] = [];
  for (let i = 0; i < topicCount; i += 1) {
    const [topic] = await t.sql<{ id: string }>(
      `insert into topics (programme_id, name, sort_order)
       values ($1, $2, $3) returning id`,
      [programme!.id, `Topic ${i}`, i],
    );
    topicIds.push(topic!.id);
  }

  const questionIds: string[] = [];
  for (let i = 0; i < questionCount; i += 1) {
    const [q] = await t.sql<{ id: string }>(
      `insert into questions
         (programme_id, topic_id, stem, options, correct_index, explanation, difficulty, teach_first, status)
       values ($1, $2, $3, $4::jsonb, 0, $5, 2, false, 'published')
       returning id`,
      [
        programme!.id,
        topicIds[i % topicCount],
        `Integration stem ${i}?`,
        JSON.stringify(["Right answer", "Wrong one", "Another wrong", "Fourth option"]),
        "Because the cause is checked first.",
      ],
    );
    questionIds.push(q!.id);
  }

  const [cohort] = await t.sql<{ id: string }>(
    `insert into cohorts (org_id, programme_id, mode, start_date, end_date, window_start, window_end, status)
     values ($1, $2, $3, '2026-01-05', '2026-01-16', '2026-01-05', '2026-01-20', 'live')
     returning id`,
    [org!.id, programme!.id, mode],
  );

  return {
    orgId: org!.id,
    programmeId: programme!.id,
    cohortId: cohort!.id,
    topicIds,
    questionIds,
  };
}

/** Enrol a learner and give them a claim. */
export async function seedLearner(
  t: TestDb,
  args: { orgId: string; cohortId: string; programmeId: string; mobile: string },
): Promise<{ learnerId: string }> {
  const [learner] = await t.sql<{ id: string }>(
    `insert into learners (org_id, mobile_e164, full_name, status, claimed_at)
     values ($1, $2, 'Integration Learner', 'active', now())
     returning id`,
    [args.orgId, args.mobile],
  );
  await t.sql(
    `insert into enrolments (cohort_id, programme_id, learner_id, status, expected_days)
     values ($1, $2, $3, 'active', 10)`,
    [args.cohortId, args.programmeId, learner!.id],
  );
  return { learnerId: learner!.id };
}

/** The learner's first working day inside the seeded window. */
export const DAY_ONE = new Date(Date.UTC(2026, 0, 5));

export { addDays };
