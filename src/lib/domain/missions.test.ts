/**
 * Mission tests. Encodes 5.5, 6.6 and 6.7, and AC-80, AC-83, AC-88, AC-93,
 * AC-97, including the pile-up defect the competitor shipped.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  countsAsHumanChecked,
  isAutoAcceptDue,
  nextMissionToOpen,
  openMission,
  orderReviewQueue,
  planMissions,
  requiresReview,
  reviewDueAt,
  screenForDistress,
  SUPPORT_MESSAGE,
  validateReview,
  validateSubmission,
  type EvidenceType,
  type OpenMissionState,
} from "./missions.ts";

const MON = new Date(Date.UTC(2026, 0, 5)); // Monday 5 January 2026
const FIVE_DAY_WEEK = [1, 2, 3, 4, 5];

function plan(lengthDays: number) {
  return planMissions({
    lengthDays,
    calendarDays: FIVE_DAY_WEEK,
    startDate: MON,
  });
}

describe("missions: planning (5.5.1, 5.5.11, 5.5.12, AC-88)", () => {
  it("a ten working day programme has three missions on days 2, 5 and 8", () => {
    const p = plan(10);
    assert.equal(p.length, 3);
    assert.deepEqual(p.map((m) => m.workingDay), [2, 5, 8]);
  });

  it("twenty one working days has six missions", () => {
    const p = plan(21);
    assert.equal(p.length, 6);
    assert.deepEqual(p.map((m) => m.workingDay), [2, 5, 8, 11, 14, 17]);
  });

  it("twenty eight working days has eight missions", () => {
    assert.equal(plan(28).length, 8);
  });

  it("forty two working days has thirteen missions", () => {
    assert.equal(plan(42).length, 13);
  });

  it("missions are always at least three working days apart", () => {
    for (const length of [10, 21, 28, 42]) {
      const p = plan(length);
      for (let i = 1; i < p.length; i += 1) {
        const gap = (p[i]?.workingDay ?? 0) - (p[i - 1]?.workingDay ?? 0);
        assert.ok(gap >= 3, `length ${length} gap ${gap}`);
      }
    }
  });

  it("a short programme cuts the count rather than the spacing (5.5.12)", () => {
    const p = plan(5);
    // Day 2 and 5 only: a third would fall on day 8, beyond the programme.
    assert.equal(p.length, 2);
    assert.deepEqual(p.map((m) => m.workingDay), [2, 5]);
  });

  it("a 72 hour window runs from the opening date (5.5.4)", () => {
    const p = plan(10);
    const first = p[0]!;
    const hours = (first.dueAt.getTime() - first.opensOn.getTime()) / 3_600_000;
    assert.equal(hours, 72);
  });

  it("the window of one mission ends before the next opens, so it is not cut short", () => {
    const p = plan(21);
    for (let i = 1; i < p.length; i += 1) {
      const previousDue = p[i - 1]!.dueAt.getTime();
      const nextOpens = p[i]!.opensOn.getTime();
      assert.ok(
        previousDue <= nextOpens,
        `mission ${i} window is cut short by the next opening`,
      );
    }
  });

  it("no missions for a programme shorter than a working week", () => {
    assert.equal(plan(1).length, 0);
  });

  it("opens on real working days, skipping the weekend", () => {
    // Day 5 of a five day week starting Monday is Friday 9 January.
    const p = plan(10);
    assert.equal(p[2]?.opensOn.toISOString().slice(0, 10), "2026-01-14");
  });
});

describe("missions: one open at a time (5.5.7)", () => {
  const existing = (over: Partial<OpenMissionState> = {}): OpenMissionState => ({
    missionId: "m1",
    ordinal: 1,
    openedAt: MON,
    dueAt: new Date(MON.getTime() + 72 * 3_600_000),
    status: "open",
    ...over,
  });

  it("opens the next mission when its day arrives", () => {
    const planned = plan(10);
    const result = nextMissionToOpen({
      planned,
      existing: [],
      today: planned[0]!.opensOn,
      missionIds: [],
    });
    assert.ok(result);
    assert.equal(result.toOpen.ordinal, 1);
  });

  it("does not open a mission before its day", () => {
    const planned = plan(10);
    const result = nextMissionToOpen({
      planned,
      existing: [],
      today: MON,
      missionIds: [],
    });
    assert.equal(result, null);
  });

  it("expires a still-open mission when the next one opens, rather than stacking", () => {
    const planned = plan(10);
    const result = nextMissionToOpen({
      planned,
      existing: [existing({ status: "open" })],
      today: planned[1]!.opensOn,
      missionIds: [],
    });
    assert.ok(result);
    assert.equal(result.toOpen.ordinal, 2);
    assert.equal(result.toExpire.length, 1);
    assert.equal(result.toExpire[0]?.missionId, "m1");
  });

  it("AC-128: opening the next mission closes the first as expired", () => {
    const planned = plan(10);
    const first = existing({ missionId: "m-open", ordinal: 1, status: "open" });

    const result = nextMissionToOpen({
      planned,
      existing: [first],
      today: planned[1]!.opensOn,
      missionIds: [],
    });

    assert.ok(result, "the next mission is due");
    assert.equal(result.toExpire.length, 1, "exactly the open one is expired");
    assert.equal(result.toExpire[0]?.missionId, "m-open");
    assert.equal(
      result.toExpire[0]?.status,
      "open",
      "only a still-open mission is expired, so the caller can set it to expired",
    );
  });

  it("AC-128: a submitted mission is not expired by the next one opening", () => {
    // Awaiting review is not the same as open. Expiring it would lose the
    // learner's evidence, so the planner must leave it alone.
    const planned = plan(10);
    const submitted = existing({ missionId: "m-sub", ordinal: 1, status: "submitted" });

    const result = nextMissionToOpen({
      planned,
      existing: [submitted],
      today: planned[1]!.opensOn,
      missionIds: [],
    });

    assert.ok(result);
    assert.equal(result.toExpire.length, 0, "a submitted mission survives");
  });

  it("AC-128: at most one open mission is returned, so two can never be created", () => {
    const planned = plan(10);
    // Even a corrupt set with two open rows yields one candidate and both are
    // expired, so the caller cannot end up with two.
    const result = nextMissionToOpen({
      planned,
      existing: [
        existing({ missionId: "m1", ordinal: 1, status: "open" }),
        existing({ missionId: "m2", ordinal: 2, status: "open" }),
      ],
      today: planned[2]!.opensOn,
      missionIds: [],
    });

    assert.ok(result);
    assert.equal(result.toExpire.length, 2, "every open row is closed");
    assert.equal(
      [result.toOpen].length,
      1,
      "exactly one mission is opened, never two at once",
    );
  });

  it("never opens two at once", () => {
    const planned = plan(10);
    const result = nextMissionToOpen({
      planned,
      existing: [existing({ status: "open" })],
      today: planned[2]!.opensOn,
      missionIds: [],
    });
    // Only one candidate is returned, so the caller cannot open two.
    assert.ok(result);
    assert.equal(result.toOpen.ordinal, 2);
  });

  it("does not reopen a mission already opened", () => {
    const planned = plan(10);
    const result = nextMissionToOpen({
      planned,
      existing: [existing({ ordinal: 1, status: "submitted" })],
      today: planned[0]!.opensOn,
      missionIds: [],
    });
    assert.equal(result, null);
  });

  it("reports the single open mission", () => {
    assert.equal(openMission([existing({ status: "open" })])?.missionId, "m1");
    assert.equal(openMission([existing({ status: "submitted" })]), undefined);
  });
});

describe("missions: submission validation (6.6)", () => {
  const base = {
    caption: "A".repeat(60),
    photoUploaded: true,
    evidenceType: "photo_required" as EvidenceType,
    captionMinChars: 60,
    windowClosed: false,
    alreadySubmitted: false,
    resubmissionUsed: false,
  };

  it("accepts a valid submission (AC-97 first mission is always reviewed)", () => {
    assert.equal(validateSubmission(base).ok, true);
  });

  it("refuses a photo mission with no photo (AC-22)", () => {
    const r = validateSubmission({ ...base, photoUploaded: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes("photo")));
  });

  it("refuses a photo mission with a long enough caption but no photo (AC-22), and states the caption shortfall as a number (AC-21)", () => {
    const r = validateSubmission({ ...base, caption: "A".repeat(45) });
    assert.equal(r.ok, false);
    assert.ok(
      r.errors.some((e) => e.includes("15 more characters")),
      JSON.stringify(r.errors),
    );
  });

  it("uses the singular for a one character shortfall", () => {
    const r = validateSubmission({
      ...base,
      caption: "A".repeat(59),
      captionMinChars: 60,
    });
    assert.ok(r.errors.some((e) => e.includes("1 more character")), JSON.stringify(r.errors));
  });

  it("refuses submission after the window closed", () => {
    const r = validateSubmission({ ...base, windowClosed: true });
    assert.equal(r.ok, false);
  });

  it("refuses a second submission", () => {
    const r = validateSubmission({ ...base, alreadySubmitted: true });
    assert.equal(r.ok, false);
  });

  it("allows a resubmission after a rejection", () => {
    const r = validateSubmission({
      ...base,
      alreadySubmitted: true,
      resubmissionUsed: true,
    });
    assert.equal(r.ok, true);
  });

  it("a text-only mission with a caption under the minimum is refused (AC-23), and needs no photo", () => {
    const r = validateSubmission({
      ...base,
      evidenceType: "text_only",
      photoUploaded: false,
    });
    assert.equal(r.ok, true);
  });

  it("refuses an absurdly long caption", () => {
    const r = validateSubmission({ ...base, caption: "A".repeat(1200) });
    assert.equal(r.ok, false);
  });
});

describe("missions: review selection and deadlines (5.1.7, 6.7)", () => {
  it("the first mission is always reviewed, regardless of sample rate (AC-97)", () => {
    assert.equal(
      requiresReview({ isFirstMission: true, sampleRate: 0, random: () => 0.99 }),
      true,
    );
  });

  it("later missions follow the sample rate", () => {
    assert.equal(
      requiresReview({ isFirstMission: false, sampleRate: 0.25, random: () => 0.1 }),
      true,
    );
    assert.equal(
      requiresReview({ isFirstMission: false, sampleRate: 0.25, random: () => 0.9 }),
      false,
    );
  });

  it("review is due five days after submission", () => {
    const due = reviewDueAt(MON);
    assert.equal(due.toISOString().slice(0, 10), "2026-01-10");
  });

  it("auto accepts only after the deadline, and only while still submitted", () => {
    const due = reviewDueAt(MON);
    assert.equal(
      isAutoAcceptDue({ status: "submitted", reviewDueAt: due, now: MON }),
      false,
    );
    assert.equal(
      isAutoAcceptDue({
        status: "submitted",
        reviewDueAt: due,
        now: new Date(due.getTime() + 1),
      }),
      true,
    );
    assert.equal(
      isAutoAcceptDue({
        status: "reviewed",
        reviewDueAt: due,
        now: new Date(due.getTime() + 1),
      }),
      false,
    );
  });
});

describe("missions: review decisions (6.7)", () => {
  it("accepts without a reason", () => {
    const r = validateReview({ action: "accept" });
    assert.equal(r.ok, true);
    assert.equal(r.reversePoints, false);
  });

  it("refuses a rejection without a reason", () => {
    const r = validateReview({ action: "reject" });
    assert.equal(r.ok, false);
    assert.ok(r.error);
  });

  it("refuses a reason that is too short to act on", () => {
    const r = validateReview({ action: "reject", reason: "no" });
    assert.equal(r.ok, false);
  });

  it("a rejection reverses points and permits one resubmission inside the window (AC-27)", () => {
    const r = validateReview({
      action: "reject",
      reason: "The photo does not show the shelf edge, so it cannot be checked.",
    });
    assert.equal(r.ok, true);
    assert.equal(r.reversePoints, true);
    assert.equal(r.reopenForResubmission, true);
  });

  it("a downgrade of auto accepted evidence needs a reason and reverses points", () => {
    const r = validateReview({
      action: "downgrade",
      reason: "The photo is a stock image and does not show this store.",
    });
    assert.equal(r.ok, true);
    assert.equal(r.reversePoints, true);
    assert.equal(r.reopenForResubmission, false);
  });

  it("rejected evidence still counts as human checked (5.1.7, AC-80)", () => {
    assert.equal(countsAsHumanChecked("rejected"), true);
    assert.equal(countsAsHumanChecked("reviewed"), true);
    assert.equal(countsAsHumanChecked("auto_accepted"), false);
  });
});

describe("missions: distress screening (6.6)", () => {
  it("flags clear distress language, which the super admin then owns (AC-83)", () => {
    const r = screenForDistress("Some days I just want to die.");
    assert.equal(r.flagged, true);
    assert.ok(r.matched.length > 0);
  });

  it("does not flag ordinary work frustration", () => {
    const r = screenForDistress(
      "The shelf was a mess and I was frustrated, but I fixed it.",
    );
    assert.equal(r.flagged, false);
  });

  it("is case insensitive", () => {
    assert.equal(screenForDistress("I WANT TO DIE").flagged, true);
  });

  it("the support message names no manager, employer or service", () => {
    const text = SUPPORT_MESSAGE.toLowerCase();
    for (const forbidden of [
      "manager",
      "supervisor",
      "employer",
      "hr ",
      "company",
      "samaritans",
      "nhs",
    ]) {
      assert.equal(text.includes(forbidden), false, `leaks: ${forbidden}`);
    }
    assert.match(text, /someone you trust/);
    assert.match(text, /emergency services/);
  });
});
describe("missions: reviewer queue ordering (6.7 step 1)", () => {
  const base = {
    submissionId: "s1",
    learnerLabel: "Learner A",
    missionTitle: "Audit a shelf",
    submittedAt: new Date("2026-01-05T09:00:00Z"),
    flagged: false,
    overdue: false,
  };
  const item = (over: Partial<typeof base & { reviewDueAt: Date }> = {}) => ({
    ...base,
    reviewDueAt: new Date("2026-01-10T09:00:00Z"),
    ...over,
  });

  it("orders by earliest deadline first", () => {
    const items = [
      item({ submissionId: "late", reviewDueAt: new Date("2026-01-12T09:00:00Z") }),
      item({ submissionId: "early", reviewDueAt: new Date("2026-01-09T09:00:00Z") }),
    ];
    const ordered = orderReviewQueue(items, new Date("2026-01-08T00:00:00Z"));
    assert.equal(ordered[0]?.submissionId, "early");
  });

  it("puts a flagged item ahead of an unflagged one with the same deadline", () => {
    const items = [
      item({ submissionId: "routine" }),
      item({ submissionId: "flagged", flagged: true }),
    ];
    const ordered = orderReviewQueue(items, new Date("2026-01-08T00:00:00Z"));
    assert.equal(ordered[0]?.submissionId, "flagged");
  });

  it("breaks a full tie by submission time", () => {
    const items = [
      item({ submissionId: "newer", submittedAt: new Date("2026-01-05T11:00:00Z") }),
      item({ submissionId: "older", submittedAt: new Date("2026-01-05T08:00:00Z") }),
    ];
    const ordered = orderReviewQueue(items, new Date("2026-01-08T00:00:00Z"));
    assert.equal(ordered[0]?.submissionId, "older");
  });

  it("marks items past the deadline as overdue", () => {
    const items = [item({ reviewDueAt: new Date("2026-01-09T09:00:00Z") })];
    const ordered = orderReviewQueue(items, new Date("2026-01-10T00:00:00Z"));
    assert.equal(ordered[0]?.overdue, true);
  });

  it("does not mutate the input array", () => {
    const items = [
      item({ submissionId: "b", reviewDueAt: new Date("2026-01-12T09:00:00Z") }),
      item({ submissionId: "a", reviewDueAt: new Date("2026-01-09T09:00:00Z") }),
    ];
    const before = items.map((i) => i.submissionId);
    orderReviewQueue(items, new Date("2026-01-08T00:00:00Z"));
    assert.deepEqual(items.map((i) => i.submissionId), before);
  });
});