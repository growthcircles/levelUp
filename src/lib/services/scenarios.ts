import "server-only";

import { randomUUID } from "node:crypto";

import { courseUseCaseBadge } from "../content/course-badge.ts";
import {
  scenariosForCourse,
  type ScenarioCardContent,
} from "../content/scenarios.ts";
import type { UseCaseBadge } from "../content/usecase-catalogue.ts";
import { localDateIn } from "../domain/orgtime.ts";
import { POINT_RULES } from "../domain/points.ts";
import { scenarioDayLabel, scenarioSlotFor } from "../domain/scenarios.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/** A scenario as the learner sees it — no answer index in the payload. */
export interface ScenarioView {
  id: string;
  prompt: string;
  options: string[];
}

export interface ScenarioAnswerView {
  choiceIndex: number;
  correct: boolean;
  correctIndex: number;
  feedback: string;
  pointsAwarded: number;
}

export interface ScenarioSlotView {
  weekStart: string;
  slot: 0 | 1;
  scenario: ScenarioView;
  answered: ScenarioAnswerView | null;
  nextSlotLabel: string;
}

export interface ScenarioCourseView {
  programmeId: string;
  programmeName: string;
  badge: UseCaseBadge;
  /** The open card for this course, or null when the course has no bank. */
  slot: ScenarioSlotView | null;
  answeredCount: number;
  earnedPoints: number;
}

interface EnrolmentRow {
  programme_id: string;
  programme: { name?: string } | null;
}

interface AttemptRow {
  programme_id: string;
  week_start: string;
  slot: number;
  scenario_key: string;
  choice_index: number;
  correct: boolean;
  points_awarded: number;
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function scenarioView(card: ScenarioCardContent): ScenarioView {
  return { id: card.id, prompt: card.prompt, options: card.options };
}

function answerView(card: ScenarioCardContent, attempt: AttemptRow): ScenarioAnswerView {
  return {
    choiceIndex: Number(attempt.choice_index),
    correct: Boolean(attempt.correct),
    correctIndex: card.correct,
    feedback: card.feedback,
    pointsAwarded: Number(attempt.points_awarded ?? 0),
  };
}

/**
 * One open scenario per enrolled course for the learner's current half-week.
 * Courses without a scenario bank are returned with `slot: null` so the page
 * can leave them out.
 */
export async function loadScenarioCourses(
  learnerId: string,
  timezone: string,
  weekStartsOn: number,
  db: Db = createServiceClient(),
): Promise<ScenarioCourseView[]> {
  const today = localDateIn(timezone);
  const slot = scenarioSlotFor(today, weekStartsOn);
  const weekStartIso = toIsoDate(slot.weekStart);

  const [{ data: enrolmentRows }, { data: attemptRows }] = await Promise.all([
    db
      .from("enrolments")
      .select("programme_id, enrolled_at, programme:programmes(name)")
      .eq("learner_id", learnerId)
      .in("status", ["active", "paused"])
      .order("enrolled_at", { ascending: false }),
    db
      .from("scenario_attempts")
      .select(
        "programme_id, week_start, slot, scenario_key, choice_index, correct, points_awarded",
      )
      .eq("learner_id", learnerId),
  ]);

  const attempts = (attemptRows ?? []) as unknown as AttemptRow[];
  const seen = new Set<string>();
  const out: ScenarioCourseView[] = [];

  for (const row of (enrolmentRows ?? []) as unknown as EnrolmentRow[]) {
    const programmeId = row.programme_id;
    if (!programmeId || seen.has(programmeId)) continue;
    seen.add(programmeId);

    const programmeName = row.programme?.name ?? "Course";
    const badge = courseUseCaseBadge({ programmeName });
    const courseAttempts = attempts.filter((a) => a.programme_id === programmeId);
    const earnedPoints = courseAttempts.reduce(
      (sum, a) => sum + Number(a.points_awarded ?? 0),
      0,
    );
    const answeredCount = courseAttempts.length;
    const bank = scenariosForCourse(programmeName);

    if (bank.length === 0) {
      out.push({
        programmeId,
        programmeName,
        badge,
        slot: null,
        answeredCount,
        earnedPoints,
      });
      continue;
    }

    const card = bank[slot.bankIndex % bank.length] as ScenarioCardContent;
    const attempt = courseAttempts.find(
      (a) =>
        a.week_start === weekStartIso &&
        Number(a.slot) === slot.slot &&
        a.scenario_key === card.id,
    );

    out.push({
      programmeId,
      programmeName,
      badge,
      slot: {
        weekStart: weekStartIso,
        slot: slot.slot,
        scenario: scenarioView(card),
        answered: attempt ? answerView(card, attempt) : null,
        nextSlotLabel: scenarioDayLabel(slot.nextSlotOn),
      },
      answeredCount,
      earnedPoints,
    });
  }

  return out;
}

export interface ScenarioAnswerInput {
  programmeId: string;
  slot: number;
  scenarioKey: string;
  choiceIndex: number;
}

export type ScenarioAnswerOutcome =
  | { ok: true; result: ScenarioAnswerView; alreadyAnswered: boolean }
  | { ok: false; reason: "not_enrolled" | "closed" | "invalid" | "error" };

/**
 * Answer the current slot's scenario card for one course.
 *
 * Graded server side so the answer key never reaches the client. The first
 * attempt in a slot is the only one that counts; a repeated request returns
 * the same result (the unique constraint on learner + course + week + slot
 * keeps that honest). A correct answer earns the scenario bonus once, through
 * the points ledger keyed on the attempt id.
 */
export async function submitScenarioAnswer(
  learnerId: string,
  timezone: string,
  weekStartsOn: number,
  input: ScenarioAnswerInput,
  db: Db = createServiceClient(),
): Promise<ScenarioAnswerOutcome> {
  if (input.slot !== 0 && input.slot !== 1) return { ok: false, reason: "invalid" };
  if (!Number.isInteger(input.choiceIndex) || input.choiceIndex < 0) {
    return { ok: false, reason: "invalid" };
  }

  const { data: enrolment } = await db
    .from("enrolments")
    .select("programme_id, programme:programmes(name)")
    .eq("learner_id", learnerId)
    .eq("programme_id", input.programmeId)
    .in("status", ["active", "paused"])
    .maybeSingle();
  if (!enrolment) return { ok: false, reason: "not_enrolled" };

  const programmeName =
    ((enrolment.programme as unknown as { name?: string } | null)?.name) ?? "";
  const bank = scenariosForCourse(programmeName);
  if (bank.length === 0) return { ok: false, reason: "invalid" };

  const today = localDateIn(timezone);
  const slot = scenarioSlotFor(today, weekStartsOn);
  const card = bank[slot.bankIndex % bank.length] as ScenarioCardContent;
  const weekStartIso = toIsoDate(slot.weekStart);

  // Only the card that is open now can be answered. A stale tab from the
  // previous slot gets "closed" rather than a point for an old scenario.
  if (input.slot !== slot.slot || input.scenarioKey !== card.id) {
    return { ok: false, reason: "closed" };
  }
  if (input.choiceIndex >= card.options.length) {
    return { ok: false, reason: "invalid" };
  }

  const existingFor = async (): Promise<AttemptRow | null> => {
    const { data } = await db
      .from("scenario_attempts")
      .select(
        "programme_id, week_start, slot, scenario_key, choice_index, correct, points_awarded",
      )
      .eq("learner_id", learnerId)
      .eq("programme_id", input.programmeId)
      .eq("week_start", weekStartIso)
      .eq("slot", slot.slot)
      .maybeSingle();
    return (data as unknown as AttemptRow | null) ?? null;
  };

  const existing = await existingFor();
  if (existing) {
    return { ok: true, result: answerView(card, existing), alreadyAnswered: true };
  }

  const correct = input.choiceIndex === card.correct;
  const attemptId = randomUUID();

  const { error: insertError } = await db.from("scenario_attempts").insert({
    id: attemptId,
    learner_id: learnerId,
    programme_id: input.programmeId,
    scenario_key: card.id,
    week_start: weekStartIso,
    slot: slot.slot,
    choice_index: input.choiceIndex,
    correct,
    points_awarded: 0,
  });

  if (insertError) {
    // Two taps at once: the unique constraint keeps the first row.
    const raced = await existingFor();
    if (raced) {
      return { ok: true, result: answerView(card, raced), alreadyAnswered: true };
    }
    console.error("scenario attempt insert failed", insertError);
    return { ok: false, reason: "error" };
  }

  let pointsAwarded = 0;
  if (correct) {
    const { error: ledgerError } = await db.from("points_ledger").insert({
      learner_id: learnerId,
      source_type: "scenario",
      source_id: attemptId,
      programme_id: input.programmeId,
      base_points: POINT_RULES.scenarioCorrect,
    });
    if (ledgerError) {
      console.error("scenario points award failed", ledgerError);
    } else {
      pointsAwarded = POINT_RULES.scenarioCorrect;
      await db
        .from("scenario_attempts")
        .update({ points_awarded: pointsAwarded })
        .eq("id", attemptId);
    }
  }

  return {
    ok: true,
    result: {
      choiceIndex: input.choiceIndex,
      correct,
      correctIndex: card.correct,
      feedback: card.feedback,
      pointsAwarded,
    },
    alreadyAnswered: false,
  };
}
