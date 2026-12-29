/**
 * Domain tests. Each block names the acceptance criteria it encodes, so a
 * failure points at the specification rather than at an implementation detail.
 *
 * Run with: node --test src/lib/domain
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  addDays,
  calendarWeeksTouched,
  cohortWindow,
  countWorkingDays,
  nthWorkingDay,
  workingDaysFrom,
} from "./calendar.ts";
import { applyAttempt, initialState, intervalFor, profileForLength, topRung } from "./spacing.ts";
import {
  canReachMastery,
  earnedBadges,
  levelProgress,
  maxMissions,
  maximumPoints,
  POINTS,
} from "./levels.ts";
import { constructBurst } from "./selection.ts";
import type { DailyChallengeCandidate, QuestionState } from "./types.ts";

const MON = new Date(Date.UTC(2026, 0, 5)); // Monday 5 January 2026
const FIVE_DAY_WEEK = [1, 2, 3, 4, 5];

function state(overrides: Partial<QuestionState> = {}): QuestionState {
  return { ...initialState("q1", MON), ...overrides };
}

// ---------------------------------------------------------------- 5.2 spacing

describe("spacing: promotion rules (AC-08, AC-09, AC-10, AC-11)", () => {
  it("AC-08: first correct at rung 0 leaves rung at 0, counter 1, due tomorrow", () => {
    const r = applyAttempt(
      state(),
      { correct: true, confidence: "certain", taughtExposure: false, practice: false, baseline: false },
      "short",
      MON,
    );
    assert.equal(r.state.rung, 0);
    assert.equal(r.state.correctsSincePromotion, 1);
    assert.equal(r.state.dueDate.toISOString().slice(0, 10), "2026-01-06");
    assert.equal(r.promoted, false);
  });

  it("AC-09: second correct promotes to rung 1 and sets a two day interval", () => {
    const r = applyAttempt(
      state({ correctsSincePromotion: 1 }),
      { correct: true, confidence: "fairly_sure", taughtExposure: false, practice: false, baseline: false },
      "short",
      MON,
    );
    assert.equal(r.state.rung, 1);
    assert.equal(r.promoted, true);
    assert.equal(r.state.dueDate.toISOString().slice(0, 10), "2026-01-07"); // +2
  });

  it("AC-10: a not-sure correct promotes on the same rule as certain", () => {
    const certain = applyAttempt(
      state({ correctsSincePromotion: 1 }),
      { correct: true, confidence: "certain", taughtExposure: false, practice: false, baseline: false },
      "short",
      MON,
    );
    const unsure = applyAttempt(
      state({ correctsSincePromotion: 1 }),
      { correct: true, confidence: "not_sure", taughtExposure: false, practice: false, baseline: false },
      "short",
      MON,
    );
    assert.equal(certain.state.rung, unsure.state.rung);
    assert.equal(certain.state.dueDate.getTime(), unsure.state.dueDate.getTime());
  });

  it("AC-11: wrong and certain resets the rung, goes due tomorrow, records a confidence gap", () => {
    const r = applyAttempt(
      state({ rung: 2, correctsSincePromotion: 0, timesSeen: 4 }),
      { correct: false, confidence: "certain", taughtExposure: false, practice: false, baseline: false },
      "short",
      MON,
    );
    assert.equal(r.state.rung, 0);
    assert.equal(r.state.correctsSincePromotion, 0);
    assert.equal(r.confidenceGap, true);
    assert.equal(r.state.dueDate.toISOString().slice(0, 10), "2026-01-06");
  });

  it("a wrong and unsure answer is not a confidence gap", () => {
    const r = applyAttempt(
      state(),
      { correct: false, confidence: "not_sure", taughtExposure: false, practice: false, baseline: false },
      "short",
      MON,
    );
    assert.equal(r.confidenceGap, false);
  });

  it("practice changes no scheduling state at all (5.2.12)", () => {
    const before = state({ rung: 2, correctsSincePromotion: 1, lastSeenOn: MON });
    const r = applyAttempt(
      before,
      { correct: true, confidence: "certain", taughtExposure: false, practice: true, baseline: false },
      "short",
      addDays(MON, 1),
    );
    assert.equal(r.state.rung, before.rung);
    assert.equal(r.state.dueDate.getTime(), before.dueDate.getTime());
    assert.equal(r.state.lastSeenOn?.getTime(), before.lastSeenOn?.getTime());
    assert.equal(r.state.timesSeen, before.timesSeen);
  });

  it("baseline creates no scheduling state (AC-66)", () => {
    const before = state();
    const r = applyAttempt(
      before,
      { correct: true, confidence: "certain", taughtExposure: false, practice: false, baseline: true },
      "short",
      MON,
    );
    assert.equal(r.state.timesSeen, 0);
    assert.equal(r.state.lastSeenOn, null);
  });
});

describe("spacing: interval profiles (5.2)", () => {
  it("short, medium and long profiles match the table", () => {
    assert.deepEqual([0, 1, 2, 3].map((r) => intervalFor("short", r)), [1, 2, 4, 8]);
    assert.deepEqual([0, 1, 2, 3].map((r) => intervalFor("medium", r)), [1, 3, 7, 14]);
    assert.deepEqual([0, 1, 2, 3, 4].map((r) => intervalFor("long", r)), [1, 3, 7, 16, 35]);
  });

  it("profile is chosen from programme length", () => {
    assert.equal(profileForLength(10), "short");
    assert.equal(profileForLength(14), "short");
    assert.equal(profileForLength(21), "medium");
    assert.equal(profileForLength(28), "medium");
    assert.equal(profileForLength(42), "long");
  });

  it("top rung is the last index of the profile", () => {
    assert.equal(topRung("short"), 3);
    assert.equal(topRung("long"), 4);
  });
});

describe("spacing: worked example (AC-73)", () => {
  /**
   * The spec's own example. Test-first reaches the top rung on day 8 of a ten
   * day programme; teach-first reaches it on day 9. This is the single most
   * important test in the file, because the level and mastery maths rest on it.
   */
  function runPath(taughtFirst: boolean) {
    let st = initialState("q", MON);
    const days = taughtFirst ? [1, 2, 3, 5, 9] : [1, 2, 4, 8];
    const reached: number[] = [];
    for (const day of days) {
      const today = addDays(MON, day - 1);
      const isFirst = st.timesSeen === 0 && st.lastSeenOn === null;
      st = applyAttempt(
        st,
        {
          correct: true,
          confidence: "certain",
          taughtExposure: taughtFirst && isFirst,
          practice: false,
          baseline: false,
        },
        "short",
        today,
      ).state;
      if (st.rung === topRung("short")) reached.push(day);
    }
    return reached;
  }

  it("test-first reaches the top rung on day 8", () => {
    assert.deepEqual(runPath(false), [8]);
  });

  it("teach-first reaches the top rung on day 9", () => {
    assert.deepEqual(runPath(true), [9]);
  });
});

// ------------------------------------------------------------------- 5.6 levels

describe("levels: maximum and progress (5.6, AC-69, D4)", () => {
  const tenDay = {
    scoredSlotsServed: 80,
    DailyChallengesCompleted: 10,
    missionsOpened: 3,
    perfectWeeksAvailable: 2,
  };

  it("a ten working day programme has a maximum of 1,180", () => {
    assert.equal(maximumPoints(tenDay), 1180);
  });

  it("the four programme lengths give 1,180, 2,460, 3,270 and 5,005", () => {
    const cases: Array<[number, number, number, number]> = [
      // length, weeks, missions, expected
      [10, 2, 3, 1180],
      [21, 5, 6, 2460],
      [28, 6, 8, 3270],
      [42, 9, 13, 5005],
    ];
    for (const [length, weeks, missions, expected] of cases) {
      const slots = length * 8;
      assert.equal(
        maximumPoints({
          scoredSlotsServed: slots,
          DailyChallengesCompleted: length,
          missionsOpened: missions,
          perfectWeeksAvailable: weeks,
        }),
        expected,
        `length ${length}`,
      );
      assert.equal(maxMissions(length), missions, `missions ${length}`);
    }
  });

  it("a flawless learner reaches 100 per cent", () => {
    // A flawless learner has had a mission reviewed, so Mastery is allowed.
    const p = levelProgress(1180, tenDay, { hasReviewedMission: true });
    assert.equal(p.percent, 100);
    assert.equal(p.level, "Mastery");
  });

  it("Mastery is withheld when no mission has been reviewed, even at 100 per cent (AC-98)", () => {
    // Points meet the threshold, but nothing about application has been checked.
    const p = levelProgress(1180, tenDay, { hasReviewedMission: false });
    assert.equal(p.percent, 100, "the points figure is unchanged");
    assert.notEqual(p.level, "Mastery", "Mastery must not be awarded on points alone");
    assert.equal(p.level, "Sharp", "the level below is shown instead");
    assert.equal(p.nextLevel, "Mastery");
    assert.ok(p.withheldReason && /reviewed/i.test(p.withheldReason));
  });

  it("a rejected mission does not unlock Mastery (AC-98)", () => {
    const p = levelProgress(1180, tenDay, {
      hasReviewedMission: true,
      hasRejectedMission: true,
    });
    assert.notEqual(p.level, "Mastery");
    assert.equal(p.level, "Sharp");
    assert.ok(p.withheldReason && /sent back/i.test(p.withheldReason));
  });

  it("Mastery is awarded once a mission is reviewed and accepted (AC-98)", () => {
    const p = levelProgress(1180, tenDay, {
      hasReviewedMission: true,
      hasRejectedMission: false,
    });
    assert.equal(p.level, "Mastery");
    assert.equal(p.withheldReason, undefined);
  });

  it("85 per cent accuracy gives 89.8 per cent, which is Sharp, not Mastery", () => {
    // 68 of 80 correct = 680 points of 800, plus 50 DailyChallenges, 300 missions, 30 weeks
    const points = 68 * 10 + 10 * 5 + 3 * 100 + 2 * 15;
    assert.equal(points, 1060);
    const p = levelProgress(points, tenDay);
    assert.equal(p.level, "Sharp");
    assert.ok(Math.abs(p.percent - 89.8) < 0.1, `got ${p.percent}`);
  });

  it("Mastery needs 85.3 per cent accuracy once every mission is confirmed", () => {
    const needed = 0.9 * 1180 - (10 * POINTS.DailyChallengeComplete + 3 * POINTS.mission + 2 * POINTS.perfectWeek);
    const accuracy = (needed / (80 * POINTS.correct)) * 100;
    assert.ok(Math.abs(accuracy - 85.25) < 0.05, `got ${accuracy}`);
  });

  it("progress never exceeds 100 per cent (AC-69)", () => {
    const p = levelProgress(99999, tenDay);
    assert.equal(p.percent, 100);
    assert.equal(p.points, 1180);
  });

  it("Mastery also needs a reviewed mission (5.6.9)", () => {
    assert.equal(canReachMastery({ percent: 95, hasReviewedMission: false, hasRejectedMission: false }), false);
    assert.equal(canReachMastery({ percent: 95, hasReviewedMission: true, hasRejectedMission: false }), true);
    assert.equal(canReachMastery({ percent: 95, hasReviewedMission: true, hasRejectedMission: true }), false);
  });
});

describe("badges: every badge can fire", () => {
  it("all eight fire when their conditions are met", () => {
    const earned = earnedBadges(
      {
        DailyChallengesCompleted: 10,
        longestStreak: 7,
        masteredItems: 5,
        calibrationFlipped: 5,
        missionsSubmitted: 3,
        missionsInProgramme: 3,
        perfectWeeks: 2,
        expectedBursts: 10,
      },
      new Set(),
    );
    assert.equal(earned.length, 8);
  });

  it("five_mastered needs five items, not four (AC-72, AC-109)", () => {
    const base = {
      DailyChallengesCompleted: 3,
      longestStreak: 2,
      calibrationFlipped: 0,
      missionsSubmitted: 1,
      missionsInProgramme: 3,
      perfectWeeks: 0,
      expectedBursts: 10,
    };

    const atFour = earnedBadges({ ...base, masteredItems: 4 }, new Set());
    assert.equal(
      atFour.includes("five_mastered"),
      false,
      "four mastered items must not award the badge",
    );

    const atFive = earnedBadges({ ...base, masteredItems: 5 }, new Set());
    assert.equal(
      atFive.includes("five_mastered"),
      true,
      "the fifth mastered item is the threshold",
    );
  });

  it("five_mastered does not fire twice (AC-72)", () => {
    const earned = earnedBadges(
      {
        DailyChallengesCompleted: 3,
        longestStreak: 2,
        masteredItems: 9,
        calibrationFlipped: 0,
        missionsSubmitted: 1,
        missionsInProgramme: 3,
        perfectWeeks: 0,
        expectedBursts: 10,
      },
      new Set(["five_mastered"]),
    );
    assert.equal(earned.includes("five_mastered"), false, "already held");
  });

  it("nothing fires for a new learner", () => {
    const earned = earnedBadges(
      {
        DailyChallengesCompleted: 0,
        longestStreak: 0,
        masteredItems: 0,
        calibrationFlipped: 0,
        missionsSubmitted: 0,
        missionsInProgramme: 3,
        perfectWeeks: 0,
        expectedBursts: 10,
      },
      new Set(),
    );
    assert.deepEqual(earned, []);
  });

  it("an awarded badge does not fire again (AC-42)", () => {
    const already = new Set(["first_burst" as const]);
    const earned = earnedBadges(
      {
        DailyChallengesCompleted: 1,
        longestStreak: 0,
        masteredItems: 0,
        calibrationFlipped: 0,
        missionsSubmitted: 0,
        missionsInProgramme: 3,
        perfectWeeks: 0,
        expectedBursts: 10,
      },
      already,
    );
    assert.equal(earned.includes("first_burst"), false);
  });
});

// ------------------------------------------------------------------ 4.2 window

describe("calendar: cohort window (4.2, C3, B35)", () => {
  it("a ten working day programme from Monday 5 January ends on Friday 16 January", () => {
    const last = nthWorkingDay(MON, 10, FIVE_DAY_WEEK);
    assert.equal(last?.toISOString().slice(0, 10), "2026-01-16");
  });

  it("the window contains 12 working days, matching the specification", () => {
    const w = cohortWindow(MON, 10, FIVE_DAY_WEEK);
    assert.equal(w.end.toISOString().slice(0, 10), "2026-01-20");
    assert.equal(w.workingDaysInWindow, 12);
    assert.equal(countWorkingDays(MON, w.end, FIVE_DAY_WEEK), 12);
  });

  it("calendar weeks touched match the level formula (D4)", () => {
    const cases: Array<[number, number]> = [
      [10, 2],
      [21, 5],
      [28, 6],
      [42, 9],
    ];
    for (const [length, weeks] of cases) {
      const days = workingDaysFrom(MON, length, FIVE_DAY_WEEK);
      assert.equal(calendarWeeksTouched(days, 1), weeks, `length ${length}`);
    }
  });
});

// --------------------------------------------------------------- 5.3 selection

function candidate(
  id: string,
  topicId: string,
  opts: {
    due?: number | null;
    rung?: number;
    timesSeen?: number;
    timesCorrect?: number;
    lastSeenOffset?: number | null;
    difficulty?: 1 | 2 | 3;
    teachFirst?: boolean;
    boosted?: boolean;
    questionType?: string;
  } = {},
): DailyChallengeCandidate {
  const {
    due = null,
    rung = 0,
    timesSeen = 0,
    timesCorrect = 0,
    lastSeenOffset = null,
    difficulty = 2,
    teachFirst = false,
    boosted = false,
    questionType,
  } = opts;
  const state: QuestionState | null =
    timesSeen === 0 && due === null
      ? null
      : {
          ...initialState(id, MON),
          rung,
          timesSeen,
          timesCorrect,
          dueDate: addDays(MON, due ?? 0),
          lastSeenOn:
            lastSeenOffset === null ? null : addDays(MON, lastSeenOffset),
        };
  return {
    question: { id, topicId, programmeId: "p1", difficulty, teachFirst, questionType },
    state,
    topicAccuracy: null,
    recentAccuracy: null,
    boosted,
  };
}

describe("selection: DailyChallenge construction (AC-13, AC-14, AC-78, AC-94)", () => {
  it("AC-94: the first DailyChallenge is full size and all new", () => {
    const pool = Array.from({ length: 20 }, (_, i) =>
      candidate(`q${i}`, `t${i % 4}`),
    );
    const plan = constructBurst(pool, {
      DailyChallengeSize: 8,
      today: MON,
      probeGapDays: 3,
      firstBurst: true,
      topicCount: 4,
      random: () => 0.5,
    });
    assert.equal(plan.items.length, 8);
    assert.equal(plan.short, false);
    assert.ok(plan.items.every((i) => i.slot === "new"));
  });

  it("mixes question types in a round when the bank has several types", () => {
    // All candidates at difficulty 2, like the demo bank where every multiple
    // choice question shares a difficulty. Without type stratification the
    // round serves one type first; with it the round alternates the types.
    const multiTopics = ["t0", "t1", "t2", "t3", "t0", "t1"];
    const singleTopics = ["t1", "t2", "t3", "t0", "t1", "t2", "t3", "t0"];
    const fillTopics = ["t2", "t3", "t0", "t1"];
    const orderingTopics = ["t3", "t0", "t1", "t2"];
    const pool = [
      ...multiTopics.map((t, i) =>
        candidate(`m${i}`, t, { questionType: "multi_choice" }),
      ),
      ...singleTopics.map((t, i) =>
        candidate(`s${i}`, t, { questionType: "single_choice" }),
      ),
      ...fillTopics.map((t, i) =>
        candidate(`f${i}`, t, { questionType: "fill_blank" }),
      ),
      ...orderingTopics.map((t, i) =>
        candidate(`o${i}`, t, { questionType: "ordering" }),
      ),
    ];
    const plan = constructBurst(pool, {
      DailyChallengeSize: 8,
      today: MON,
      probeGapDays: 3,
      firstBurst: true,
      topicCount: 4,
      random: () => 0.5,
    });
    const types = plan.items
      .map((item) => pool.find((c) => c.question.id === item.questionId)?.question.questionType)
      .sort();
    assert.deepEqual(types, [
      "fill_blank",
      "fill_blank",
      "multi_choice",
      "multi_choice",
      "ordering",
      "ordering",
      "single_choice",
      "single_choice",
    ]);
  });

  it("still mixes types when the whole bank sits in one topic (cap fallback)", () => {
    // The demo bank shape: one topic, 25 questions across four types, all at
    // difficulty 2. The per-topic cap fills only two slots in the new tier, so
    // the fallback must keep the stratified order or the round reverts to one
    // type first.
    const pool = [
      ...Array.from({ length: 11 }, (_, i) =>
        candidate(`s${i}`, "t0", { questionType: "single_choice" }),
      ),
      ...Array.from({ length: 6 }, (_, i) =>
        candidate(`m${i}`, "t0", { questionType: "multi_choice" }),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        candidate(`f${i}`, "t0", { questionType: "fill_blank" }),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        candidate(`o${i}`, "t0", { questionType: "ordering" }),
      ),
    ];
    const plan = constructBurst(pool, {
      DailyChallengeSize: 8,
      today: MON,
      probeGapDays: 3,
      firstBurst: true,
      topicCount: 1,
      random: () => 0.5,
    });
    const types = plan.items
      .map((item) => pool.find((c) => c.question.id === item.questionId)?.question.questionType)
      .sort();
    assert.deepEqual(types, [
      "fill_blank",
      "fill_blank",
      "multi_choice",
      "multi_choice",
      "ordering",
      "ordering",
      "single_choice",
      "single_choice",
    ]);
  });

  it("AC-78 (demo): from the second DailyChallenge at most six items are unseen", () => {
    const seen = Array.from({ length: 8 }, (_, i) =>
      candidate(`s${i}`, `t${i % 4}`, { timesSeen: 2, timesCorrect: 2, due: 1, rung: 1 }),
    );
    const unseen = Array.from({ length: 10 }, (_, i) =>
      candidate(`n${i}`, `t${(i + 2) % 4}`),
    );
    const plan = constructBurst([...seen, ...unseen], {
      DailyChallengeSize: 8,
      today: MON,
      probeGapDays: 3,
      firstBurst: false,
      topicCount: 4,
      random: () => 0.5,
    });
    const newCount = plan.items.filter((i) => i.slot === "new").length;
    assert.ok(newCount <= 6, `got ${newCount} new items`);
  });

  it("AC-13: no topic contributes more than two, and four topics appear", () => {
    const pool = Array.from({ length: 24 }, (_, i) =>
      candidate(`q${i}`, `t${i % 4}`, { due: 0 }),
    );
    const plan = constructBurst(pool, {
      DailyChallengeSize: 8,
      today: MON,
      probeGapDays: 3,
      firstBurst: false,
      topicCount: 4,
      random: () => 0.5,
    });
    const counts = new Map<string, number>();
    for (const item of plan.items) {
      counts.set(item.topicId, (counts.get(item.topicId) ?? 0) + 1);
    }
    for (const [, n] of counts) assert.ok(n <= 2, `topic got ${n}`);
    assert.ok(counts.size >= 4, `only ${counts.size} topics`);
    assert.equal(plan.fourTopicRuleFailed, false);
  });

  it("a boosted topic may contribute four (AC-37)", () => {
    const pool = [
      ...Array.from({ length: 6 }, (_, i) =>
        candidate(`b${i}`, "boosted", { due: 0, boosted: true }),
      ),
      ...Array.from({ length: 6 }, (_, i) =>
        candidate(`o${i}`, `t${i % 3}`, { due: 0 }),
      ),
    ];
    const plan = constructBurst(pool, {
      DailyChallengeSize: 8,
      today: MON,
      probeGapDays: 3,
      firstBurst: false,
      topicCount: 4,
      random: () => 0.5,
    });
    const boosted = plan.items.filter((i) => i.topicId === "boosted").length;
    assert.ok(boosted <= 4, `boosted got ${boosted}`);
    assert.ok(boosted >= 3, `boosted only got ${boosted}`);
  });

  it("AC-54: an item is never served twice in one DailyChallenge", () => {
    const pool = Array.from({ length: 10 }, (_, i) =>
      candidate(`q${i}`, `t${i % 4}`, { due: 0 }),
    );
    const plan = constructBurst(pool, {
      DailyChallengeSize: 8,
      today: MON,
      probeGapDays: 3,
      firstBurst: false,
      topicCount: 4,
      random: () => 0.5,
    });
    const ids = plan.items.map((i) => i.questionId);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("tie-break is deterministic: oldest due date, then lowest rung (C10)", () => {
    const pool = [
      candidate("c", "t0", { due: -1, rung: 2, timesSeen: 3 }),
      candidate("a", "t1", { due: -3, rung: 2, timesSeen: 3 }),
      candidate("b", "t2", { due: -1, rung: 0, timesSeen: 3 }),
    ];
    const planA = constructBurst(pool, {
      DailyChallengeSize: 3, today: MON, probeGapDays: 3, firstBurst: false, topicCount: 3, random: () => 0.5,
    });
    const planB = constructBurst([...pool].reverse(), {
      DailyChallengeSize: 3, today: MON, probeGapDays: 3, firstBurst: false, topicCount: 3, random: () => 0.5,
    });
    assert.deepEqual(
      planA.items.map((i) => i.questionId),
      planB.items.map((i) => i.questionId),
    );
    assert.equal(planA.items[0]?.questionId, "a"); // due -3 is oldest
  });

  it("AC-56: an item past the probe gap is eligible, but a due item is taken by tier 1 first", () => {
    const pastGap = candidate("p", "t0", {
      timesSeen: 2, timesCorrect: 2, lastSeenOffset: -4, due: 5,
    });
    const plan = constructBurst([pastGap], {
      DailyChallengeSize: 1, today: MON, probeGapDays: 3, firstBurst: false, topicCount: 1, random: () => 0.5,
    });
    assert.equal(plan.items[0]?.slot, "probe");
  });

  it("reports a short DailyChallenge rather than pretending (5.3.4b)", () => {
    const plan = constructBurst([candidate("only", "t0")], {
      DailyChallengeSize: 8, today: MON, probeGapDays: 3, firstBurst: true, topicCount: 1, random: () => 0.5,
    });
    assert.equal(plan.items.length, 1);
    assert.equal(plan.short, true);
    assert.ok(plan.shortReason);
  });

  it("fills all eight slots on a first DailyChallenge from three topics (5.3.4b fallback)", () => {
    // Three topics at the per-topic cap of two fill only six slots. The fallback
    // relaxing the cap for unseen items is what stops a small bank serving short
    // while the screen copy promises eight questions.
    const bank = Array.from({ length: 9 }, (_, i) =>
      candidate(`q${i}`, `t${i % 3}`),
    );
    const plan = constructBurst(bank, {
      DailyChallengeSize: 8, today: MON, probeGapDays: 3, firstBurst: true, topicCount: 3, random: () => 0.5,
    });
    assert.equal(plan.items.length, 8, "the DailyChallenge is full");
    assert.equal(plan.short, false);
  });
});
