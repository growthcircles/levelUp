import "server-only";

import { addDays, daysBetween } from "../domain/calendar.ts";
import type { DailyChallengeCandidate, QuestionState } from "../domain/types.ts";
import { Confidence } from "../domain/types.ts";
import { createServiceClient } from "../supabase/service.ts";
import type {
  AttemptSnapshot,
  DailyChallengeRepository,
  DailyChallengeRow,
  EnrolmentContext,
  QuestionForGrading,
  QuestionPresentation,
  StoredBurstItem,
} from "./ports.ts";
import type { QuestionType, QuestionBody, QuestionAnswer, SingleChoiceAnswer, MultiChoiceAnswer, FillBlankAnswer, OrderingAnswer, CategoriseAnswer } from "../domain/question-types.ts";

type Db = ReturnType<typeof createServiceClient>;

function asDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function asDbDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/**
 * Supabase implementation of the DailyChallenge repository.
 *
 * Uses the service client throughout, because question rows must not be
 * readable by a learner through RLS (3.3.2). Every method is scoped by the
 * learner id or DailyChallenge id passed in, so authorisation is the caller's job and is
 * done once, in the route, from the session.
 */
export class SupabaseLessonRepository implements DailyChallengeRepository {
  private db: Db;

  constructor(db: Db = createServiceClient()) {
    this.db = db;
  }

  async getEnrolments(learnerId: string): Promise<EnrolmentContext[]> {
    const { data, error } = await this.db
      .from("enrolments")
      .select(
        `id, cohort_id, programme_id, status,
         cohort:cohorts!inner(mode, window_start, window_end, review_sample_rate),
         programme:programmes!inner(interval_profile, probe_gap_days, DailyChallenge_size)`,
      )
      .eq("learner_id", learnerId)
      .in("status", ["active", "paused"]);

    if (error || !data) {
      // A silent empty list here reads to the learner as "no access", which is
      // the most confusing possible failure. Log loudly instead.
      console.error(
        "getEnrolments failed:",
        error?.message ?? "no error but no data returned",
      );
      return [];
    }

    return data.map((row) => {
      const cohort = row.cohort as unknown as {
        mode: "reinforcement" | "standalone";
        window_start: string;
        window_end: string;
      };
      const programme = row.programme as unknown as {
        interval_profile: "short" | "medium" | "long";
        probe_gap_days: number;
        DailyChallenge_size: number;
      };
      return {
        enrolmentId: row.id as string,
        cohortId: row.cohort_id as string,
        programmeId: row.programme_id as string,
        mode: cohort.mode,
        intervalProfile: programme.interval_profile,
        probeGapDays: programme.probe_gap_days,
        DailyChallengeSize: programme.DailyChallenge_size,
        calendarDays: [1, 2, 3, 4, 5],
        windowStart: asDate(cohort.window_start),
        windowEnd: asDate(cohort.window_end),
      } satisfies EnrolmentContext;
    });
  }

  async getCandidates(
    learnerId: string,
    enrolmentIds: string[],
    today: Date,
  ): Promise<DailyChallengeCandidate[]> {
    void learnerId;
    void today;

    // The candidate pool is the learner's programmes, nothing else. The SQL
    // repository expresses this with an enrolment join; here it is two queries.
    // Pulling every published question in the database was a real defect: a
    // learner on one course was served items from every other course in the org.
    const { data: enrolments } = await this.db
      .from("enrolments")
      .select("programme_id")
      .in("id", enrolmentIds)
      .in("status", ["active", "paused"]);

    const programmeIds = [
      ...new Set((enrolments ?? []).map((e) => e.programme_id as string)),
    ];
    if (programmeIds.length === 0) return [];

    const { data: questions, error } = await this.db
      .from("questions")
      .select("id, topic_id, programme_id, difficulty, teach_first, question_type")
      .eq("status", "published")
      .eq("is_assessment", false)
      .in("programme_id", programmeIds);

    if (error || !questions) return [];

    const ids = questions.map((q) => q.id as string);
    const { data: states } = await this.db
      .from("question_states")
      .select("*")
      .eq("learner_id", learnerId)
      .in("question_id", ids);

    const stateByQuestion = new Map<string, QuestionState>();
    for (const s of states ?? []) {
      stateByQuestion.set(s.question_id as string, {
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

    return questions.map((q) => ({
      question: {
        id: q.id as string,
        topicId: q.topic_id as string,
        programmeId: q.programme_id as string,
        difficulty: q.difficulty as 1 | 2 | 3,
        teachFirst: Boolean(q.teach_first),
        questionType: (q.question_type as string | null) ?? undefined,
      },
      state: stateByQuestion.get(q.id as string) ?? null,
      topicAccuracy: null,
      recentAccuracy: null,
      boosted: false,
    }));
  }

  async countTopics(programmeIds: string[]): Promise<number> {
    const { data } = await this.db
      .from("topics")
      .select("id")
      .in("programme_id", programmeIds);
    return data?.length ?? 0;
  }

  async findBurst(
    learnerId: string,
    localDate: Date,
    programmeId?: string,
  ): Promise<DailyChallengeRow | null> {
    let query = this.db
      .from("DailyChallenges")
      .select(
        "id, learner_id, local_date, programme_id, is_baseline, status, cohort_ids",
      )
      .eq("learner_id", learnerId)
      .eq("local_date", asDbDate(localDate));
    if (programmeId) query = query.eq("programme_id", programmeId);
    const { data } = await query.limit(1).maybeSingle();

    if (!data) return null;
    return this.row(data);
  }

  async findBurstById(DailyChallengeId: string): Promise<DailyChallengeRow | null> {
    const { data } = await this.db
      .from("DailyChallenges")
      .select(
        "id, learner_id, local_date, programme_id, is_baseline, status, cohort_ids",
      )
      .eq("id", DailyChallengeId)
      .maybeSingle();
    return data ? this.row(data) : null;
  }

  private row(data: Record<string, unknown>): DailyChallengeRow {
    return {
      id: data.id as string,
      learnerId: data.learner_id as string,
      localDate: asDate(data.local_date as string),
      programmeId: (data.programme_id as string | null) ?? null,
      isBaseline: Boolean(data.is_baseline),
      status: data.status as DailyChallengeRow["status"],
      cohortIds: (data.cohort_ids as string[]) ?? [],
    };
  }

  async getBurstItems(DailyChallengeId: string): Promise<StoredBurstItem[]> {
    const { data } = await this.db
      .from("DailyChallenge_items")
      .select("question_id, position, is_probe, is_repeat, option_order, cohort_id")
      .eq("DailyChallenge_id", DailyChallengeId)
      .order("position", { ascending: true });

    return (data ?? []).map((row) => ({
      questionId: row.question_id as string,
      position: row.position as number,
      isProbe: Boolean(row.is_probe),
      isRepeat: Boolean(row.is_repeat),
      optionOrder: (row.option_order as number[]) ?? [],
      cohortId: (row.cohort_id as string | null) ?? null,
    }));
  }

  async createBurst(args: {
    learnerId: string;
    localDate: Date;
    programmeId?: string;
    isBaseline: boolean;
    cohortIds: string[];
  }): Promise<DailyChallengeRow> {
    const { data, error } = await this.db
      .from("DailyChallenges")
      .insert({
        learner_id: args.learnerId,
        local_date: asDbDate(args.localDate),
        programme_id: args.programmeId ?? null,
        is_baseline: args.isBaseline,
        cohort_ids: args.cohortIds,
        status: "open",
      })
      .select(
        "id, learner_id, local_date, programme_id, is_baseline, status, cohort_ids",
      )
      .single();

    if (error || !data) {
      throw new Error(`Could not create DailyChallenge: ${error?.message ?? "unknown"}`);
    }
    return {
      id: data.id as string,
      learnerId: data.learner_id as string,
      localDate: asDate(data.local_date as string),
      programmeId: (data.programme_id as string | null) ?? null,
      isBaseline: Boolean(data.is_baseline),
      status: "open",
      cohortIds: args.cohortIds,
    };
  }

  async saveItems(DailyChallengeId: string, items: StoredBurstItem[]): Promise<void> {
    const rows = items.map((item) => ({
      DailyChallenge_id: DailyChallengeId,
      question_id: item.questionId,
      position: item.position,
      is_probe: item.isProbe,
      is_repeat: item.isRepeat ?? false,
      option_order: item.optionOrder,
      cohort_id: item.cohortId,
    }));
    const { error } = await this.db.from("DailyChallenge_items").insert(rows);
    if (error) throw new Error(`Could not save DailyChallenge items: ${error.message}`);
  }

  async getPresentations(ids: string[]): Promise<QuestionPresentation[]> {
    const { data } = await this.db
      .from("questions")
      .select("id, programme_id, stem, teach_first, card_id, question_type, body")
      .in("id", ids);

    return (data ?? []).map((q) => ({
      id: q.id as string,
      programmeId: q.programme_id as string,
      stem: q.stem as string,
      teachFirst: Boolean(q.teach_first),
      cardId: (q.card_id as string | null) ?? null,
      questionType: (q.question_type as QuestionType) ?? "single_choice",
      body: (q.body as QuestionBody) ?? { options: [] },
    }));
  }

  async getQuestionsForGrading(ids: string[]): Promise<QuestionForGrading[]> {
    const { data } = await this.db
      .from("questions")
      .select("id, question_type, answer, explanation, feedback_correct, feedback_incorrect, teachback, body")
      .in("id", ids);

    return (data ?? []).map((q) => {
      const qType = (q.question_type as QuestionType) ?? "single_choice";
      const answerJson = q.answer as Record<string, unknown>;
      let correctAnswer: QuestionAnswer;

      switch (qType) {
        case "single_choice":
          correctAnswer = {
            correctIndex: (answerJson.correctIndex as number) ?? 0,
          } as SingleChoiceAnswer;
          break;
        case "multi_choice":
          correctAnswer = {
            correctIndices: (answerJson.correctIndices as number[]) ?? [],
          } as MultiChoiceAnswer;
          break;
        case "fill_blank":
          correctAnswer = {
            values: (answerJson.values as string[]) ?? [],
          } as FillBlankAnswer;
          break;
        case "ordering":
          correctAnswer = {
            order: (answerJson.order as number[]) ?? [],
          } as OrderingAnswer;
          break;
        case "categorise":
          correctAnswer = {
            bucketByItem: (answerJson.bucketByItem as number[]) ?? [],
          } as CategoriseAnswer;
          break;
        default:
          correctAnswer = { correctIndex: 0 } as SingleChoiceAnswer;
      }

      return {
        id: q.id as string,
        questionType: qType,
        correctAnswer,
        explanation: q.explanation as string,
        feedbackCorrect: (q.feedback_correct as string | null) ?? null,
        feedbackIncorrect: (q.feedback_incorrect as string | null) ?? null,
        teachback: (q.teachback as string | null) ?? null,
        body: (q.body as QuestionBody) ?? { options: [] },
      };
    });
  }

  async getQuestionState(
    learnerId: string,
    questionId: string,
  ): Promise<QuestionState | null> {
    const { data } = await this.db
      .from("question_states")
      .select("*")
      .eq("learner_id", learnerId)
      .eq("question_id", questionId)
      .maybeSingle();

    if (!data) return null;
    return {
      questionId: data.question_id as string,
      rung: data.rung as number,
      correctsSincePromotion: data.corrects_since_promotion as number,
      dueDate: asDate(data.due_date as string),
      lastSeenOn: data.last_seen_on ? asDate(data.last_seen_on as string) : null,
      timesSeen: data.times_seen as number,
      timesCorrect: data.times_correct as number,
      firstCorrect: (data.first_correct as boolean | null) ?? null,
      probeGapSeen: (data.probe_gap_seen as number) ?? 0,
    };
  }

  async hasAttempt(DailyChallengeId: string, questionId: string): Promise<boolean> {
    const { data } = await this.db
      .from("attempts")
      .select("id")
      .eq("DailyChallenge_id", DailyChallengeId)
      .eq("question_id", questionId)
      .maybeSingle();
    return Boolean(data);
  }

  async getAttempt(
    DailyChallengeId: string,
    questionId: string,
  ): Promise<AttemptSnapshot | null> {
    // The column is `response` JSONB now; select it explicitly.
    const { data } = await this.db
      .from("attempts")
      .select("response, correct")
      .eq("DailyChallenge_id", DailyChallengeId)
      .eq("question_id", questionId)
      .maybeSingle();
    if (!data) return null;
    return {
      response: (data.response ?? {}) as AttemptSnapshot["response"],
      correct: Boolean(data.correct),
    };
  }

  async getAnsweredItems(
    DailyChallengeId: string,
  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>> {
    const { data } = await this.db
      .from("attempts")
      .select("question_id, correct, confidence")
      .eq("DailyChallenge_id", DailyChallengeId);

    const answered: Record<string, { correct: boolean; confidence: Confidence }> = {};
    for (const row of data ?? []) {
      answered[row.question_id as string] = {
        correct: Boolean(row.correct),
        confidence: (row.confidence as Confidence) ?? "fairly_sure",
      };
    }
    return answered;
  }
  async getWrongAnswersByConfidence(learnerId: string): Promise<string[]> {
    // Only a wrong answer rated "certain" (Very sure) enters the repeat pool
    // (spec section 4): wrong with A little sure / Not sure never qualifies.
    // Only the learner's latest attempt on a question counts, so a question
    // answered correctly later leaves the pool, and a wrong + Very sure repeat
    // stays eligible for a future round.
    const { data } = await this.db
      .from("attempts")
      .select("question_id, correct, confidence, created_at")
      .eq("learner_id", learnerId)
      .order("created_at", { ascending: false });

    const seen = new Set<string>();
    const eligible: string[] = [];
    for (const row of data ?? []) {
      const questionId = row.question_id as string;
      if (seen.has(questionId)) continue; // a later attempt exists; only the latest counts
      seen.add(questionId);
      if (row.correct === false && row.confidence === "certain") {
        eligible.push(questionId);
      }
    }
    return eligible;
  }


  async saveAttempt(args: {
    learnerId: string;
    DailyChallengeId: string;
    questionId: string;
    confidence: Confidence;
    response: AttemptSnapshot["response"];
    correct: boolean;
    cardShown: boolean;
    isProbe: boolean;
    isTaughtExposure: boolean;
    isPractice: boolean;
    isBaseline: boolean;
    rungBefore: number | null;
    rungAfter: number | null;
  }): Promise<void> {
    const { error } = await this.db.from("attempts").insert({
      learner_id: args.learnerId,
      DailyChallenge_id: args.DailyChallengeId,
      question_id: args.questionId,
      confidence: args.confidence,
      response: args.response,
      correct: args.correct,
      card_shown: args.cardShown,
      is_probe: args.isProbe,
      is_taught_exposure: args.isTaughtExposure,
      is_practice: args.isPractice,
      is_baseline: args.isBaseline,
      rung_before: args.rungBefore,
      rung_after: args.rungAfter,
    });
    if (error) {
      // The unique constraint on (DailyChallenge_id, question_id) is the anti-double-award
      // mechanism (4.4.2, AC-41), so a conflict here is expected and not fatal.
      if (!error.message.includes("duplicate key")) {
        throw new Error(`Could not save attempt: ${error.message}`);
      }
    }
  }

  async saveQuestionState(
    learnerId: string,
    state: QuestionState,
  ): Promise<void> {
    const { error } = await this.db.from("question_states").upsert(
      {
        learner_id: learnerId,
        question_id: state.questionId,
        rung: state.rung,
        corrects_since_promotion: state.correctsSincePromotion,
        due_date: asDbDate(state.dueDate),
        last_seen_on: state.lastSeenOn ? asDbDate(state.lastSeenOn) : null,
        times_seen: state.timesSeen,
        times_correct: state.timesCorrect,
        first_correct: state.firstCorrect,
        probe_gap_seen: state.probeGapSeen,
      },
      { onConflict: "learner_id,question_id" },
    );
    if (error) throw new Error(`Could not save state: ${error.message}`);
  }

  async completeBurst(
    DailyChallengeId: string,
    score: number,
    durationMs: number,
  ): Promise<void> {
    const { error } = await this.db
      .from("DailyChallenges")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        score,
        duration_ms: durationMs,
      })
      .eq("id", DailyChallengeId);
    if (error) throw new Error(`Could not complete DailyChallenge: ${error.message}`);
  }

  async hasCompletedAnyBurst(
    learnerId: string,
    programmeIds: string[],
  ): Promise<boolean> {
    void programmeIds;
    const { data } = await this.db
      .from("DailyChallenges")
      .select("id")
      .eq("learner_id", learnerId)
      .eq("status", "completed")
      .limit(1);
    return Boolean(data && data.length > 0);
  }
}

/** Helper used by the route layer to express the window check in the spec's terms. */
export function isWithinWindow(
  today: Date,
  windowStart: Date,
  windowEnd: Date,
): boolean {
  return daysBetween(windowStart, today) >= 0 && daysBetween(today, windowEnd) >= 0;
}

export { addDays };
