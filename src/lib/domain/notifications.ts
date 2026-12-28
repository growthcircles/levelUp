/**
 * Notification eligibility, 03-design-document.md 8.9 and AC-31 to AC-33.
 *
 * The governing idea in 8.9.8 and 8.9.9 is that nothing is gated on a push
 * arriving. A cue is a nudge, not a dependency, so every refusal here is a
 * normal outcome rather than an error.
 */

import { addDays } from "./calendar.ts";

export type NudgementKind = "daily_nudge" | "daily_cue" | "digest" | "window_notice";

export interface NudgeContext {
  /** Organisation-local today. */
  today: Date;
  /** The learner's chosen window, resolved to a send time elsewhere. */
  withinCohortWindow: boolean;
  /** True when today's DailyChallenge is already complete. */
  DailyChallengeCompletedToday: boolean;
  /** True when today is a working day for this learner (5.7.8). */
  isWorkingDay: boolean;
  /** True when the enrolment is paused, withdrawn or completed. */
  isActive: boolean;
  /** True when the contract window has closed, which outranks the cohort (6.10). */
  contractExpired: boolean;
  /** Consecutive nudges delivered but not opened, most recent first. */
  consecutiveUnopened: number;
  /** True when the learner has push enabled. */
  pushEnabled: boolean;
  /** Day of the current streak. */
  streak: number;
}

export type SendDecision =
  | { send: true; kind: NudgementKind; reason: string }
  | { send: false; reason: string };

const UNOPENED_BEFORE_WEEKLY = 3;

/**
 * Whether to send a daily nudge.
 *
 * Order matters. The refusals that are about entitlement come first, then the
 * ones about the learner's own state, because a message about entitlement would
 * be wrong if the learner simply already finished.
 */
export function shouldSendDailyNudge(ctx: NudgeContext): SendDecision {
  if (ctx.contractExpired) {
    return { send: false, reason: "The contract has ended, and it outranks the cohort window." };
  }
  if (!ctx.isActive) {
    return { send: false, reason: "The enrolment is not active." };
  }
  if (!ctx.withinCohortWindow) {
    return { send: false, reason: "Outside the cohort window." };
  }
  if (ctx.DailyChallengeCompletedToday) {
    return { send: false, reason: "Today's DailyChallenge is already complete (AC-31)." };
  }
  if (!ctx.isWorkingDay) {
    return { send: false, reason: "Not a working day for this learner." };
  }
  if (!ctx.pushEnabled) {
    return { send: false, reason: "Push is not enabled on this device." };
  }
  if (ctx.consecutiveUnopened >= UNOPENED_BEFORE_WEEKLY) {
    return {
      send: false,
      reason: `Frequency drops to weekly after ${UNOPENED_BEFORE_WEEKLY} unopened nudges (AC-32).`,
    };
  }
  return { send: true, kind: "daily_nudge", reason: "A working day with the DailyChallenge outstanding." };
}

/**
 * Whether this learner is in the weekly fallback rather than silent.
 *
 * AC-32 says frequency drops to weekly rather than stopping, so an unengaged
 * learner must still be reached occasionally. Stopping entirely is the failure
 * the criterion exists to prevent.
 */
export function isInWeeklyFallback(ctx: NudgeContext): boolean {
  return ctx.consecutiveUnopened >= UNOPENED_BEFORE_WEEKLY;
}

/**
 * Whether the weekly fallback fires today.
 *
 * Sent on the learner's first working day of the week, so it is predictable and
 * does not depend on when the threshold was crossed.
 */
export function shouldSendWeeklyFallback(args: {
  ctx: NudgeContext;
  /** True when today is the first working day of the learner's week. */
  isFirstWorkingDayOfWeek: boolean;
}): SendDecision {
  const { ctx } = args;
  if (ctx.contractExpired || !ctx.isActive || !ctx.withinCohortWindow) {
    return { send: false, reason: "Not entitled to a cue right now." };
  }
  if (ctx.DailyChallengeCompletedToday) {
    return { send: false, reason: "Today's DailyChallenge is already complete (AC-31)." };
  }
  if (!isInWeeklyFallback(ctx)) {
    return { send: false, reason: "Not in the weekly fallback." };
  }
  if (!args.isFirstWorkingDayOfWeek) {
    return { send: false, reason: "The weekly fallback sends on the first working day." };
  }
  return { send: true, kind: "daily_nudge", reason: "Weekly fallback after three unopened nudges." };
}

/**
 * The daily cue for the client contact, 8.9.7.
 *
 * One line and the app link, ready to paste into the channel the client already
 * uses. It names no learner and carries no figure, because it is designed to be
 * forwarded to a group chat.
 */
export function buildClientCue(args: {
  programmeName: string;
  appUrl: string;
  /** Non-zero only where the operator has approved naming the number. */
  learnersYetToComplete: number;
}): { text: string; forwardable: true } {
  const base = `Today's ${args.programmeName} DailyChallenge is ready. It takes about four minutes: ${args.appUrl}`;
  if (args.learnersYetToComplete <= 0) {
    return { text: base, forwardable: true };
  }
  // A count is aggregate, so it is safe to forward. It names nobody.
  return {
    text: `${base} ${args.learnersYetToComplete} still to complete.`,
    forwardable: true,
  };
}

/**
 * Whether a window notice should go out before a cohort closes.
 * Sent once, a week before, so the close is not a surprise (6.10).
 */
export function shouldSendWindowNotice(args: {
  today: Date;
  windowEnd: Date;
  alreadySent: boolean;
  isActive: boolean;
}): SendDecision {
  if (!args.isActive) return { send: false, reason: "The enrolment is not active." };
  if (args.alreadySent) {
    return { send: false, reason: "A window notice has already been sent." };
  }
  const daysLeft = Math.round(
    (args.windowEnd.getTime() - args.today.getTime()) / 86_400_000,
  );
  if (daysLeft < 0) return { send: false, reason: "The window has already closed." };
  if (daysLeft > 7) {
    return { send: false, reason: `The window closes in ${daysLeft} days, which is too early to warn.` };
  }
  return {
    send: true,
    kind: "window_notice",
    reason: `The window closes in ${daysLeft} day${daysLeft === 1 ? "" : "s"}.`,
  };
}

/** The week boundary check the fallback depends on. */
export function isFirstWorkingDayOfWeek(args: {
  today: Date;
  weekStart: Date;
  workingDays: number[];
}): boolean {
  const weekday = args.today.getUTCDay() === 0 ? 7 : args.today.getUTCDay();
  if (!args.workingDays.includes(weekday)) return false;

  // Walk back to the week start, looking for any earlier working day.
  let cursor = addDays(args.weekStart, 0);
  while (cursor.getTime() < args.today.getTime()) {
    const wd = cursor.getUTCDay() === 0 ? 7 : cursor.getUTCDay();
    if (args.workingDays.includes(wd)) return false;
    cursor = addDays(cursor, 1);
  }
  return true;
}
