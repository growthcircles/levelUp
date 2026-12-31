/**
 * Scenario cadence: twice a week, one scenario card per enrolled course.
 *
 * A week is split into two slots aligned to the organisation's week start:
 * the first four days (slot 0) and the last three (slot 1). A slot's card is
 * replaced when the next slot opens — it does not pile up like a to-do list.
 * Which card a slot deals comes from the absolute week number, so the bank
 * rotates for everyone and repeats only after it has been used up.
 */

import { addDays, daysBetween, weekStartOf } from "./calendar.ts";

/** Two scenario slots per calendar week. */
export const SCENARIO_SLOTS_PER_WEEK = 2;

/** Days in slot 0; the remainder of the seven-day week is slot 1. */
const FIRST_SLOT_DAYS = 4;

const DAY_MS = 86_400_000;

export interface ScenarioSlot {
  /** UTC-midnight date the week starts on (honours the org week start). */
  weekStart: Date;
  /** Absolute week number; increments by one every week. */
  weekIndex: number;
  /** 0 for the first slot of the week, 1 for the second. */
  slot: 0 | 1;
  /** Position in the scenario bank: `weekIndex * 2 + slot`. */
  bankIndex: number;
  /** UTC-midnight date when the next slot opens. */
  nextSlotOn: Date;
}

/** Where today falls in the twice-a-week scenario schedule. */
export function scenarioSlotFor(today: Date, weekStartsOn: number): ScenarioSlot {
  const weekStart = weekStartOf(today, weekStartsOn);
  const dayIndex = daysBetween(weekStart, today);
  const slot: 0 | 1 = dayIndex < FIRST_SLOT_DAYS ? 0 : 1;
  const weekIndex = Math.floor(weekStart.getTime() / (7 * DAY_MS));
  const nextSlotOn =
    slot === 0 ? addDays(weekStart, FIRST_SLOT_DAYS) : addDays(weekStart, 7);
  return {
    weekStart,
    weekIndex,
    slot,
    bankIndex: weekIndex * SCENARIO_SLOTS_PER_WEEK + slot,
    nextSlotOn,
  };
}

/** "Friday 1 January" — a day a learner reads, from a UTC-midnight local date. */
export function scenarioDayLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}
