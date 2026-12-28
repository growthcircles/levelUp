/**
 * In-memory repository for service tests.
 *
 * This is deliberately small and honest: it implements the port exactly, so a
 * test that passes here is testing the service logic, not a mock's behaviour.
 */

import { addDays } from "../domain/calendar.ts";
import { initialState } from "../domain/spacing.ts";
import type { DailyChallengeCandidate, Confidence, QuestionState } from "../domain/types.ts";
import type {
  QuestionType,
  QuestionBody,
  QuestionAnswer,
  Response,
} from "../domain/question-types.ts";
import type {
  DailyChallengeRepository,
  DailyChallengeRow,
  EnrolmentContext,
  QuestionForGrading,
  QuestionPresentation,
  StoredBurstItem,
  AttemptSnapshot,
} from "./ports.ts";

export interface SeedQuestion {
  id: string;
  programmeId: string;
  topicId: string;
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  teachback?: string | null;
  teachFirst?: boolean;
  cardId?: string | null;
  difficulty?: 1 | 2 | 3;
  questionType?: QuestionType;
  body?: QuestionBody;
  correctAnswer?: QuestionAnswer;
}

export type SeedEnrolment = EnrolmentContext;

export class InMemoryRepo implements DailyChallengeRepository {
  questions = new Map<string, SeedQuestion>();
  enrolments = new Map<string, EnrolmentContext[]>();
  states = new Map<string, QuestionState>();
  DailyChallenges = new Map<string, DailyChallengeRow & { items: StoredBurstItem[] }>();
  attempts = new Map<string, Map<string, { response: Response; correct: boolean; confidence: Confidence }>>();
  savedAttempts: Array<Record<string, unknown>> = [];
  topicCount = 4;
  private seq = 0;

  private key(learnerId: string, questionId: string): string {
    return `${learnerId}:${questionId}`;
  }

  async getEnrolments(learnerId: string): Promise<EnrolmentContext[]> {
    return this.enrolments.get(learnerId) ?? [];
  }

  async getCandidates(
    learnerId: string,
    enrolmentIds: string[],
    today: Date,
  ): Promise<DailyChallengeCandidate[]> {
    const programmeIds = new Set(
      (this.enrolments.get(learnerId) ?? [])
        .filter((e) => enrolmentIds.includes(e.enrolmentId))
        .map((e) => e.programmeId),
    );
    const out: DailyChallengeCandidate[] = [];
    for (const q of this.questions.values()) {
      if (!programmeIds.has(q.programmeId)) continue;
      out.push({
        question: {
          id: q.id,
          topicId: q.topicId,
          programmeId: q.programmeId,
          difficulty: q.difficulty ?? 2,
          teachFirst: q.teachFirst ?? false,
        },
        state: this.states.get(this.key(learnerId, q.id)) ?? null,
        topicAccuracy: null,
        recentAccuracy: null,
        boosted: false,
      });
    }
    void today;
    return out;
  }

  async countTopics(): Promise<number> {
    return this.topicCount;
  }

  async findBurst(
    learnerId: string,
    localDate: Date,
    programmeId?: string,
  ): Promise<DailyChallengeRow | null> {
    for (const b of this.DailyChallenges.values()) {
      if (
        b.learnerId === learnerId &&
        b.localDate.toISOString().slice(0, 10) ===
          localDate.toISOString().slice(0, 10) &&
        (!programmeId || b.programmeId === programmeId)
      ) {
        return b;
      }
    }
    return null;
  }

  async findBurstById(DailyChallengeId: string): Promise<DailyChallengeRow | null> {
    return this.DailyChallenges.get(DailyChallengeId) ?? null;
  }

  async getBurstItems(DailyChallengeId: string): Promise<StoredBurstItem[]> {
    return this.DailyChallenges.get(DailyChallengeId)?.items ?? [];
  }

  async createBurst(args: {
    learnerId: string;
    localDate: Date;
    programmeId?: string;
    isBaseline: boolean;
    cohortIds: string[];
  }): Promise<DailyChallengeRow> {
    this.seq += 1;
    const row: DailyChallengeRow & { items: StoredBurstItem[] } = {
      id: `lesson-${this.seq}`,
      learnerId: args.learnerId,
      localDate: args.localDate,
      programmeId: args.programmeId ?? null,
      isBaseline: args.isBaseline,
      status: "open",
      cohortIds: args.cohortIds,
      items: [],
    };
    this.DailyChallenges.set(row.id, row);
    return row;
  }

  async saveItems(DailyChallengeId: string, items: StoredBurstItem[]): Promise<void> {
    const b = this.DailyChallenges.get(DailyChallengeId);
    if (b) b.items = items;
  }

  async getPresentations(ids: string[]): Promise<QuestionPresentation[]> {
    return ids
      .map((id) => this.questions.get(id))
      .filter((q): q is SeedQuestion => Boolean(q))
      .map((q) => {
        // Default a legacy seed (options + correctIndex) to single choice. The
        // default must be applied before the body fallback is chosen, otherwise
        // the condition tests `undefined` and every option list comes back empty.
        const type = q.questionType ?? "single_choice";
        return {
          id: q.id,
          programmeId: q.programmeId,
          stem: q.stem,
          teachFirst: q.teachFirst ?? false,
          cardId: q.cardId ?? null,
          questionType: type,
          body:
            q.body ??
            (type === "single_choice" || type === "multi_choice"
              ? { options: q.options }
              : { options: [] }),
        };
      });
  }

  async getQuestionsForGrading(ids: string[]): Promise<QuestionForGrading[]> {
    return ids
      .map((id) => this.questions.get(id))
      .filter((q): q is SeedQuestion => Boolean(q))
      .map((q) => {
        const type = q.questionType ?? "single_choice";
        return {
          id: q.id,
          questionType: type,
          correctAnswer: this.correctAnswerFor(q),
          explanation: q.explanation ?? "",
          teachback: q.teachback ?? null,
          body:
            q.body ??
            (type === "single_choice" || type === "multi_choice"
              ? { options: q.options }
              : { options: [] }),
        };
      });
  }

  async getQuestionState(
    learnerId: string,
    questionId: string,
  ): Promise<QuestionState | null> {
    return this.states.get(this.key(learnerId, questionId)) ?? null;
  }

  async hasAttempt(DailyChallengeId: string, questionId: string): Promise<boolean> {
    return this.attempts.get(DailyChallengeId)?.has(questionId) ?? false;
  }

  async getAttempt(DailyChallengeId: string, questionId: string): Promise<AttemptSnapshot | null> {
    const attempts = this.attempts.get(DailyChallengeId);
    if (!attempts) return null;
    const found = attempts.get(questionId);
    if (!found) return null;
    return { response: found.response ?? {}, correct: found.correct };
  }

  async getAnsweredItems(
    DailyChallengeId: string,
  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>> {
    const out: Record<string, { correct: boolean; confidence: Confidence }> = {};
    for (const [questionId, found] of this.attempts.get(DailyChallengeId) ?? []) {
      out[questionId] = { correct: found.correct, confidence: found.confidence };
    }
    return out;
  }

  async getWrongAnswersByConfidence(learnerId: string): Promise<string[]> {
    const rank: Record<Confidence, number> = { certain: 2, fairly_sure: 1, not_sure: 0 };
    const rows = (this.savedAttempts as Array<{
      learnerId: string;
      questionId: string;
      confidence: Confidence;
      correct: boolean;
    }>).filter(
      (a) => a.learnerId === learnerId && !a.correct,
    );
    rows.sort((a, b) => (rank[b.confidence] ?? 0) - (rank[a.confidence] ?? 0));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of rows) {
      const id = r.questionId;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  }

  async saveAttempt(args: {
    learnerId: string;
    DailyChallengeId: string;
    questionId: string;
    confidence: Confidence;
    response: Response;
    correct: boolean;
    cardShown: boolean;
    isProbe: boolean;
    isTaughtExposure: boolean;
    isPractice: boolean;
    isBaseline: boolean;
    rungBefore: number | null;
    rungAfter: number | null;
  }): Promise<void> {
    const map =
      this.attempts.get(args.DailyChallengeId) ??
      new Map<string, { response: Response; correct: boolean; confidence: Confidence }>();
    map.set(args.questionId, {
      response: args.response,
      correct: args.correct,
      confidence: args.confidence,
    });
    this.attempts.set(args.DailyChallengeId, map);
    this.savedAttempts.push({ ...args });
  }

  async saveQuestionState(
    learnerId: string,
    state: QuestionState,
  ): Promise<void> {
    this.states.set(this.key(learnerId, state.questionId), state);
  }

  async completeBurst(DailyChallengeId: string): Promise<void> {
    const b = this.DailyChallenges.get(DailyChallengeId);
    if (b) b.status = "completed";
  }

  async hasCompletedAnyBurst(learnerId: string): Promise<boolean> {
    return [...this.DailyChallenges.values()].some(
      (b) => b.learnerId === learnerId && b.status === "completed",
    );
  }

  // ---- test helpers

  completeExistingBurst(DailyChallengeId: string): void {
    const b = this.DailyChallenges.get(DailyChallengeId);
    if (b) b.status = "completed";
  }

  seedOpenState(learnerId: string, questionId: string, rung: number, lastSeen: Date): void {
    this.states.set(this.key(learnerId, questionId), {
      ...initialState(questionId, lastSeen),
      rung,
      dueDate: addDays(lastSeen, 7),
      lastSeenOn: lastSeen,
      timesSeen: 2,
      timesCorrect: 2,
    });
  }

  private correctAnswerFor(q: SeedQuestion): QuestionAnswer {
    if (q.correctAnswer) return q.correctAnswer;
    // A legacy seed with no explicit type is a single choice question, so the
    // answer key is its `correctIndex`. Testing the raw field would fall through
    // to the empty multi-select answer and mark every correct tap wrong.
    switch (q.questionType ?? "single_choice") {
      case "single_choice":
        return { correctIndex: q.correctIndex };
      default:
        return { correctIndices: [] };
    }
  }
}
