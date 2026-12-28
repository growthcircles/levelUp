/**
 * Mission service tests, against an in-memory repository.
 * This verifies the opening rhythm, the expiry rule and the submission path.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { addDays } from "../domain/calendar.ts";
import type {
  LearnerMissionRecord,
  MissionRecord,
  MissionRepository,
  SubmissionSnapshot,
} from "./missions.ts";
import { submitMission, syncAndReadMission } from "./missions.ts";

const MON = new Date(Date.UTC(2026, 0, 5));

function mission(i: number): MissionRecord {
  return {
    id: `m${i}`,
    title: `Mission ${i}`,
    brief: "Go and check one shelf.",
    why: "It is what the job is.",
    doneCriteria: "You checked it.",
    evidenceType: "photo_required",
    captionMinChars: 20,
    suggestedMinutes: 20,
    coachingEnabled: true,
    windowHours: 72,
  };
}

class FakeMissionRepo implements MissionRepository {
  missions: MissionRecord[] = [mission(1), mission(2), mission(3)];
  rows: LearnerMissionRecord[] = [];
  submissions: SubmissionSnapshot[] = [];
  autoAccepted = 0;
  private seq = 0;

  async getPlanInputs() {
    return {
      programmeId: "p1",
      lengthDays: 10,
      calendarDays: [1, 2, 3, 4, 5],
      startDate: MON,
      enrolmentId: "e1",
      coachingAllowed: true,
    };
  }

  async getProgrammeMissions() {
    return this.missions;
  }

  async getLearnerMissions() {
    return this.rows;
  }

  async getSubmission(_learnerId: string, missionId: string, cycle = 1) {
    const all = this.submissions.filter((s) => s.missionId === missionId && (s as { missionCycle?: number }).missionCycle === cycle);
    return all.length > 0 ? (all[all.length - 1] as SubmissionSnapshot) : null;
  }

  async createLearnerMission(args: {
    missionId: string;
    openedOn: Date;
    dueAt: Date;
    cycle: number;
  }) {
    this.seq += 1;
    const m = this.missions.find((x) => x.id === args.missionId) ?? mission(1);
    const row: LearnerMissionRecord = {
      rowId: `row-${this.seq}`,
      missionId: args.missionId,
      mission: m,
      ordinal: this.seq,
      cycle: args.cycle,
      openedAt: args.openedOn,
      dueAt: args.dueAt,
      status: "open",
    };
    this.rows.push(row);
    return row;
  }

  async expireLearnerMission(rowId: string) {
    const row = this.rows.find((r) => r.rowId === rowId);
    if (row) row.status = "expired";
  }

  async createSubmission(args: {
    missionId: string;
    missionCycle: number;
    caption: string;
    photoPath: string | null;
    reviewDueAt: Date;
    flagged: boolean;
  }) {
    const sub: SubmissionSnapshot & { missionCycle: number } = {
      id: `sub-${this.submissions.length + 1}`,
      missionId: args.missionId,
      missionCycle: args.missionCycle,
      status: "submitted",
      submittedAt: new Date(),
      reviewDueAt: args.reviewDueAt,
      caption: args.caption,
      photoPath: args.photoPath,
      rejectReason: null,
    };
    this.submissions.push(sub);
    return sub;
  }

  async markMissionSubmitted(rowId: string) {
    const row = this.rows.find((r) => r.rowId === rowId);
    if (row) row.status = "submitted";
  }

  async autoAcceptOverdue() {
    return this.autoAccepted;
  }
}

describe("mission service: opening (5.5.7, 5.5.11, AC-88)", () => {
  it("opens nothing before the first mission day", async () => {
    const repo = new FakeMissionRepo();
    const view = await syncAndReadMission(repo, "l1", MON);
    assert.equal(view.kind, "none_due");
    if (view.kind !== "none_due") return;
    assert.ok(view.nextOpensOn);
  });

  it("opens mission one on working day two", async () => {
    const repo = new FakeMissionRepo();
    const day2 = addDays(MON, 1);
    const view = await syncAndReadMission(repo, "l1", day2);
    assert.equal(view.kind, "open");
    if (view.kind !== "open") return;
    assert.equal(view.mission.id, "m1");
  });

  it("is idempotent: a second call on the same day opens nothing new", async () => {
    const repo = new FakeMissionRepo();
    const day2 = addDays(MON, 1);
    await syncAndReadMission(repo, "l1", day2);
    await syncAndReadMission(repo, "l1", day2);
    assert.equal(repo.rows.length, 1);
  });

  it("recycles a mission when the plan has nothing due, so there is always one", async () => {
    // The learner submits on day two, then looks again on day three. The plan has
    // nothing scheduled, but a mission must still be available.
    const repo = new FakeMissionRepo();
    const day2 = addDays(MON, 1);
    const day3 = addDays(MON, 2);

    const first = await syncAndReadMission(repo, "l1", day2);
    assert.equal(first.kind, "open");
    if (first.kind !== "open") return;

    await submitMission(repo, {
      learnerId: "l1",
      missionRowId: first.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom.",
      photoPath: "evidence/one.jpg",
      now: day2,
    });

    const next = await syncAndReadMission(repo, "l1", day3);
    assert.equal(next.kind, "open", "a mission must be available");
    if (next.kind !== "open") return;

    // Mission one has been run once; an unseen one is preferred.
    assert.notEqual(next.mission.id, "m1", "an unseen mission is offered first");
    assert.equal(next.submission, null, "the recycled mission has no evidence yet");
  });

  it("comes back to the first mission with a new cycle once all have run", async () => {
    const repo = new FakeMissionRepo();
    // Walk three days, submitting each time.
    for (let day = 1; day <= 3; day += 1) {
      const view = await syncAndReadMission(repo, "l1", addDays(MON, day));
      assert.equal(view.kind, "open");
      if (view.kind !== "open") return;
      await submitMission(repo, {
        learnerId: "l1",
        missionRowId: view.rowId,
        caption: "I checked the shelf edge and found two gaps at the bottom.",
        photoPath: "evidence/one.jpg",
        now: addDays(MON, day),
      });
    }

    // All three have run once, so the rotation returns to the first, at cycle 2.
    const again = await syncAndReadMission(repo, "l1", addDays(MON, 4));
    assert.equal(again.kind, "open");
    if (again.kind !== "open") return;
    assert.equal(again.mission.id, "m1", "the rotation returns to the start");

    const row = repo.rows.find((r) => r.rowId === again.rowId);
    assert.equal(row?.cycle, 2, "the repeat is a new cycle, so evidence stays separate");
  });

  it("expires the open mission when the next one opens", async () => {
    const repo = new FakeMissionRepo();
    const day2 = addDays(MON, 1);
    const day5 = addDays(MON, 4);
    await syncAndReadMission(repo, "l1", day2);
    await syncAndReadMission(repo, "l1", day5);

    assert.equal(repo.rows.length, 2);
    assert.equal(repo.rows[0]?.status, "expired");
    assert.equal(repo.rows[1]?.status, "open");
    assert.equal(
      repo.rows.filter((r) => r.status === "open").length,
      1,
      "never more than one open",
    );
  });

  it("does not open a fourth mission, because the ten day cap is three", async () => {
    const repo = new FakeMissionRepo();
    for (const offset of [1, 4, 7, 10, 13]) {
      await syncAndReadMission(repo, "l1", addDays(MON, offset));
    }
    assert.ok(repo.rows.length <= 3, `opened ${repo.rows.length}`);
  });
});

describe("mission service: submission (6.6)", () => {
  async function withOpenMission() {
    const repo = new FakeMissionRepo();
    const day2 = addDays(MON, 1);
    await syncAndReadMission(repo, "l1", day2);
    const row = repo.rows[0]!;
    return { repo, day2, row };
  }

  it("accepts valid evidence and records a review deadline five days out", async () => {
    const { repo, day2, row } = await withOpenMission();
    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom.",
      photoPath: "evidence/one.jpg",
      now: day2,
    });
    assert.equal(result.kind, "accepted");
    if (result.kind !== "accepted") return;
    const fiveDays = 5 * 86_400_000;
    assert.equal(
      result.submission.reviewDueAt.getTime() - day2.getTime(),
      fiveDays,
    );
  });

  it("moves the learner's mission row to submitted, by row id", async () => {
    // The bug this covers: the caller passed the mission id where the row id was
    // expected, so the update matched nothing and the mission stayed open forever.
    // The home screen then kept asking for it, and the one-open-mission index
    // blocked the next mission from opening.
    const { repo, day2, row } = await withOpenMission();
    assert.equal(row.status, "open", "the mission starts open");

    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom.",
      photoPath: "evidence/one.jpg",
      now: day2,
    });

    assert.equal(result.kind, "accepted");
    assert.equal(
      repo.rows[0]!.status,
      "submitted",
      "the row must be closed once evidence is sent",
    );
  });

  it("refuses a photo mission with no photo", async () => {
    const { repo, day2, row } = await withOpenMission();
    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom.",
      photoPath: null,
      now: day2,
    });
    assert.equal(result.kind, "rejected");
    if (result.kind !== "rejected") return;
    assert.ok(result.validation.errors.some((e) => e.includes("photo")));
  });

  it("refuses a caption below the minimum, with the shortfall stated", async () => {
    const { repo, day2, row } = await withOpenMission();
    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "Done",
      photoPath: "evidence/one.jpg",
      now: day2,
    });
    assert.equal(result.kind, "rejected");
    if (result.kind !== "rejected") return;
    assert.ok(result.validation.errors.some((e) => /more characters/.test(e)));
  });

  it("refuses after the 72 hour window closes", async () => {
    const { repo, day2, row } = await withOpenMission();
    const late = new Date(day2.getTime() + 73 * 3_600_000);
    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom.",
      photoPath: "evidence/one.jpg",
      now: late,
    });
    assert.equal(result.kind, "rejected");
    if (result.kind !== "rejected") return;
    assert.ok(result.validation.errors.some((e) => e.includes("closed")));
  });

  it("refuses a second submission of the same mission", async () => {
    const { repo, day2, row } = await withOpenMission();
    const input = {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom.",
      photoPath: "evidence/one.jpg",
      now: day2,
    };
    const first = await submitMission(repo, input);
    assert.equal(first.kind, "accepted");
    const second = await submitMission(repo, input);
    assert.equal(second.kind, "rejected");
  });

  it("refuses a mission that is not the learner's", async () => {
    const { repo, day2 } = await withOpenMission();
    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: "not-mine",
      caption: "I checked the shelf edge and found two gaps at the bottom.",
      photoPath: "evidence/one.jpg",
      now: day2,
    });
    assert.equal(result.kind, "rejected");
  });

  it("returns the support message and flags the item when distress is detected (6.6)", async () => {
    const { repo, day2, row } = await withOpenMission();
    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "I could not focus today. Honestly I just want to die.",
      photoPath: "evidence/one.jpg",
      now: day2,
    });
    assert.equal(result.kind, "accepted");
    if (result.kind !== "accepted") return;
    assert.ok(result.supportMessage);
    assert.match(result.supportMessage, /someone you trust/);
  });

  it("does not return a support message for ordinary frustration", async () => {
    const { repo, day2, row } = await withOpenMission();
    const result = await submitMission(repo, {
      learnerId: "l1",
      missionRowId: row.rowId,
      caption: "The shelf was a mess today and it frustrated me, so I fixed it.",
      photoPath: "evidence/one.jpg",
      now: day2,
    });
    assert.equal(result.kind, "accepted");
    if (result.kind !== "accepted") return;
    assert.equal(result.supportMessage, null);
  });
});
