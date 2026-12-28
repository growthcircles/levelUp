/**
 * Calendar rules, 03-design-document.md 5.7 and 5.6.
 *
 * Everything here is deliberately timezone free. Callers pass dates that are
 * already local to the organisation, because the spec (AC-51, AC-52) makes the
 * organisation timezone the single source of truth for every date boundary.
 */

/** ISO weekday of a date: 1 = Monday, 7 = Sunday. */
export function isoWeekday(d: Date): number {
  const day = d.getUTCDay(); // 0 = Sunday
  return day === 0 ? 7 : day;
}

/** Midnight UTC for a date, so comparisons are exact and DST is irrelevant. */
export function startOfDayUTC(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

export function addDays(d: Date, days: number): Date {
  const base = startOfDayUTC(d);
  base.setUTCDate(base.getUTCDate() + days);
  return base;
}

/** Whole days from a to b, ignoring time of day. Negative when b is earlier. */
export function daysBetween(a: Date, b: Date): number {
  return Math.round(
    (startOfDayUTC(b).getTime() - startOfDayUTC(a).getTime()) / 86_400_000,
  );
}

export function isWorkingDay(d: Date, workingDays: number[]): boolean {
  return workingDays.includes(isoWeekday(d));
}

/**
 * The nth working day counting from `start`, inclusive.
 * `workingDays` follows ISO numbering. Returns null if no working days at all.
 */
export function nthWorkingDay(
  start: Date,
  n: number,
  workingDays: number[],
): Date | null {
  if (n < 1 || workingDays.length === 0) return null;
  let cur = startOfDayUTC(start);
  let count = isWorkingDay(cur, workingDays) ? 1 : 0;

  if (count === 0) {
    // Walk forward to the first working day.
    let guard = 0;
    while (!isWorkingDay(cur, workingDays)) {
      cur = addDays(cur, 1);
      if (++guard > 14) return null;
    }
    count = 1;
  }

  while (count < n) {
    cur = addDays(cur, 1);
    if (isWorkingDay(cur, workingDays)) count += 1;
  }
  return cur;
}

/** All working days from `start`, `count` of them. */
export function workingDaysFrom(
  start: Date,
  count: number,
  workingDays: number[],
): Date[] {
  const out: Date[] = [];
  for (let i = 1; i <= count; i += 1) {
    const d = nthWorkingDay(start, i, workingDays);
    if (d) out.push(d);
  }
  return out;
}

/** Count working days in an inclusive range. */
export function countWorkingDays(
  from: Date,
  to: Date,
  workingDays: number[],
): number {
  let n = 0;
  let cur = startOfDayUTC(from);
  const end = startOfDayUTC(to);
  while (cur.getTime() <= end.getTime()) {
    if (isWorkingDay(cur, workingDays)) n += 1;
    cur = addDays(cur, 1);
  }
  return n;
}

/**
 * The Monday-aligned week start for a date, honouring a custom week start.
 * `weekStart` is ISO: 1 for Monday, 7 for Sunday.
 */
export function weekStartOf(d: Date, weekStart: number): Date {
  const wd = isoWeekday(d);
  const delta = (wd - weekStart + 7) % 7;
  return addDays(d, -delta);
}

/**
 * Distinct calendar weeks touched by a set of working days, aligned to the
 * organisation week start. This is what `perfect_weeks_available` means in
 * 5.6: a 21 working day programme on a five day week touches five calendar
 * weeks, not four, and the learner can earn all five.
 */
export function calendarWeeksTouched(
  workingDaysInProgramme: Date[],
  weekStart: number,
): number {
  const keys = new Set<string>();
  for (const d of workingDaysInProgramme) {
    keys.add(weekStartOf(d, weekStart).toISOString().slice(0, 10));
  }
  return keys.size;
}

/**
 * The cohort window from the rule in 4.2: count `lengthDays` working days from
 * the start, then add 35 per cent of elapsed calendar days as slack.
 *
 * Worked example from the spec: start Monday 5 January 2026 in a five day week,
 * the tenth working day is Friday 16 January, 12 elapsed days inclusive, slack
 * round(0.35 * 12) = 4, window ends Tuesday 20 January, which contains 12
 * working days.
 */
export function cohortWindow(
  startDate: Date,
  lengthDays: number,
  workingDays: number[],
): { start: Date; end: Date; workingDaysInWindow: number } {
  const lastProgrammeDay = nthWorkingDay(startDate, lengthDays, workingDays);
  if (!lastProgrammeDay) {
    throw new Error("Programme has no working days");
  }
  const elapsed = daysBetween(startDate, lastProgrammeDay) + 1;
  const slack = Math.round(0.35 * elapsed);
  const end = addDays(lastProgrammeDay, slack);
  return {
    start: startOfDayUTC(startDate),
    end,
    workingDaysInWindow: countWorkingDays(startDate, end, workingDays),
  };
}