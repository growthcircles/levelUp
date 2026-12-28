/**
 * Points, levels and badges, 03-design-document.md 5.6 and 01 section 7.5.
 *
 * The level maximum is computed per learner from opportunities actually served,
 * not from a programme level formula, because a late joiner, a short programme
 * or fewer published missions must all reduce the ceiling (5.6.13 to 5.6.19).
 *
 * Mission points count toward level progress only once confirmed (5.6.12a).
 */

export const POINTS = {
  DailyChallengeComplete: 5,
  correct: 10,
  mission: 100,
  perfectWeek: 15,
} as const;

export const LEVEL_THRESHOLDS = [
  { name: "Foundation", percent: 20 },
  { name: "Momentum", percent: 40 },
  { name: "Consistent", percent: 60 },
  { name: "Sharp", percent: 75 },
  { name: "Mastery", percent: 90 },
] as const;

export type LevelName = (typeof LEVEL_THRESHOLDS)[number]["name"];

export interface OpportunityCounts {
  /** Scored slots actually served. Excludes baseline and practice. */
  scoredSlotsServed: number;
  /** DailyChallenges completed. Excludes baseline (AC-66, G-07). */
  DailyChallengesCompleted: number;
  /** Missions opened for this learner, confirmed or not. */
  missionsOpened: number;
  /** Calendar weeks touched by the programme, per 5.6 / D4. */
  perfectWeeksAvailable: number;
}

/**
 * The maximum this learner could have earned.
 *
 * `scoredSlotsServed x 10` counts every answer they were actually offered, so a
 * DailyChallenge served short or a late join lowers the ceiling with them.
 */
export function maximumPoints(c: OpportunityCounts): number {
  return (
    c.scoredSlotsServed * POINTS.correct +
    c.DailyChallengesCompleted * POINTS.DailyChallengeComplete +
    c.missionsOpened * POINTS.mission +
    c.perfectWeeksAvailable * POINTS.perfectWeek
  );
}

export interface LevelProgress {
  /** Confirmed points, clamped to the maximum. */
  points: number;
  maximum: number;
  percent: number;
  level: LevelName | null;
  nextLevel: LevelName | null;
  percentToNext: number | null;
  /**
   * Set when a level was met on points but withheld for a reason the learner can
   * act on. Today that is only Mastery, which needs a mission a person reviewed
   * (AC-98). The sentence is shown to the learner as written.
   */
  withheldReason?: string;
}

/** Mastery is the level that carries evidence, not just points (AC-98). */
const EVIDENCE_LEVEL: LevelName = "Mastery";

/**
 * Progress toward a level. Clamped at 100 per cent (5.6.16); with a flat ten per
 * correct answer the clamp is a safety net rather than a routine correction.
 *
 * Mastery is withheld when no mission has been reviewed, even if the points
 * threshold is met. Points alone say the questions were answered well; they say
 * nothing about application, which is what the level claims.
 *
 * The gate defaults to on. A caller that genuinely has no reviewer data must say
 * so explicitly, because the failure mode of forgetting is awarding a claim
 * about application that nothing supports.
 */
export function levelProgress(
  confirmedPoints: number,
  counts: OpportunityCounts,
  opts: { hasReviewedMission?: boolean; hasRejectedMission?: boolean } = {},
): LevelProgress {
  const maximum = maximumPoints(counts);
  if (maximum <= 0) {
    return {
      points: 0,
      maximum: 0,
      percent: 0,
      level: null,
      nextLevel: LEVEL_THRESHOLDS[0]?.name ?? null,
      percentToNext: LEVEL_THRESHOLDS[0]?.percent ?? null,
    };
  }
  const clamped = Math.min(Math.max(confirmedPoints, 0), maximum);
  const percent = (clamped / maximum) * 100;

  // The rule itself lives in canReachMastery, so the level shown and the rule the
  // tests hold cannot drift apart. Before this, the function existed and was
  // tested, but levelProgress never called it, so Mastery was awarded on points
  // alone (AC-98).
  const masteryAllowed = canReachMastery({
    percent,
    hasReviewedMission: opts.hasReviewedMission === true,
    hasRejectedMission: opts.hasRejectedMission === true,
  });

  let level: LevelName | null = null;
  let nextLevel: LevelName | null = null;
  let percentToNext: number | null = null;
  let withheldReason: string | undefined;

  for (const t of LEVEL_THRESHOLDS) {
    if (percent < t.percent) {
      nextLevel = t.name;
      percentToNext = t.percent;
      break;
    }
    if (!masteryAllowed && t.name === EVIDENCE_LEVEL) {
      nextLevel = EVIDENCE_LEVEL;
      percentToNext = t.percent;
      withheldReason = opts.hasRejectedMission
        ? "Mastery needs a mission that a person reviewed and accepted. Your last mission was sent back, so it does not count yet."
        : "Mastery needs a mission that a person has reviewed. Your points already pass the threshold.";
      break;
    }
    level = t.name;
  }

  return {
    points: clamped,
    maximum,
    percent,
    level,
    nextLevel,
    percentToNext,
    ...(withheldReason ? { withheldReason } : {}),
  };
}

/** Missions are capped by programme length (5.5.1). */
export function maxMissions(lengthDays: number): number {
  return Math.max(2, Math.round(lengthDays * 0.3));
}

/**
 * Mastery needs a reviewed mission as well as 90 per cent (5.6.9).
 * A rejected mission blocks it until resolved (5.6.10).
 */
export function canReachMastery(args: {
  percent: number;
  hasReviewedMission: boolean;
  hasRejectedMission: boolean;
}): boolean {
  return (
    args.percent >= 90 && args.hasReviewedMission && !args.hasRejectedMission
  );
}

// --------------------------------------------------------------------- badges

export const BADGE_CODES = [
  "first_burst",
  "streak_7",
  "five_mastered",
  "calibration_fixed",
  "mission_first",
  "missions_all",
  "perfect_week",
  "programme_complete",
] as const;

export type BadgeCode = (typeof BADGE_CODES)[number];

export interface BadgeContext {
  DailyChallengesCompleted: number;
  longestStreak: number;
  masteredItems: number;
  calibrationFlipped: number;
  missionsSubmitted: number;
  missionsInProgramme: number;
  perfectWeeks: number;
  expectedBursts: number;
}

/**
 * Badges are milestone linked and fire once per scope key.
 * Returns the badges newly earned, given what has already been awarded.
 */
export function earnedBadges(
  ctx: BadgeContext,
  already: Set<BadgeCode>,
): BadgeCode[] {
  const out: BadgeCode[] = [];
  const add = (code: BadgeCode, condition: boolean) => {
    if (condition && !already.has(code)) out.push(code);
  };
  add("first_burst", ctx.DailyChallengesCompleted >= 1);
  add("streak_7", ctx.longestStreak >= 7);
  add("five_mastered", ctx.masteredItems >= 5);
  add("calibration_fixed", ctx.calibrationFlipped >= 5);
  add("mission_first", ctx.missionsSubmitted >= 1);
  add(
    "missions_all",
    ctx.missionsInProgramme > 0 &&
      ctx.missionsSubmitted >= ctx.missionsInProgramme,
  );
  add("perfect_week", ctx.perfectWeeks >= 1);
  add(
    "programme_complete",
    ctx.expectedBursts > 0 && ctx.DailyChallengesCompleted >= ctx.expectedBursts,
  );
  return out;
}
