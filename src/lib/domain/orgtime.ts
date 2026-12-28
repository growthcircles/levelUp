/**
 * Organisation-local time, 03-design-document.md 5.7, AC-51 and AC-52.
 *
 * Every date boundary in the product is the organisation's, never the device's.
 * The competitor's audit found four contradicting dates on one screen, all of
 * which came from letting the client guess. So this is the only function
 * allowed to answer "what day is it".
 */

import { addDays } from "./calendar.ts";

/**
 * Today's calendar date in the given IANA timezone, returned as a Date at UTC
 * midnight so comparisons are exact and daylight saving cannot shift a DailyChallenge.
 */
export function localDateIn(timezone: string, now: Date = new Date()): Date {
  // en-CA renders as YYYY-MM-DD, which avoids month and day ambiguity.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return new Date(`${parts}T00:00:00.000Z`);
}

/** ISO weekday of a UTC-midnight date: 1 = Monday, 7 = Sunday. */
function isoWeekday(d: Date): number {
  const day = d.getUTCDay();
  return day === 0 ? 7 : day;
}

/**
 * The first day of the learner's current week, honouring a custom week start.
 * Used for the once-per-week reflection rule and the weekly leaderboard reset.
 */
export function weekStartIn(
  timezone: string,
  weekStartsOn: number,
  now: Date = new Date(),
): Date {
  const today = localDateIn(timezone, now);
  const delta = (isoWeekday(today) - weekStartsOn + 7) % 7;
  return addDays(today, -delta);
}

/**
 * Whether a moment falls on the local date of a given window boundary.
 * Kept separate so the inclusive comparison is stated once.
 */
export function isLocalDateOnOrAfter(
  timezone: string,
  boundary: Date,
  now: Date = new Date(),
): boolean {
  return localDateIn(timezone, now).getTime() >= boundary.getTime();
}

/**
 * A short greeting for the header: good morning, good afternoon or good evening.
 *
 * Deliberately plain English with no idiom, so it survives translation into
 * Arabic without becoming strange (8.6).
 */
export function greetingIn(timezone: string, now: Date = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      hour12: false,
    }).format(now),
  );
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * A date a person reads, for example "Tuesday 1 December".
 *
 * No year, because a learner knows which year it is and the extra four characters
 * cost a line at 360 px.
 */
export function longDateIn(timezone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
}
