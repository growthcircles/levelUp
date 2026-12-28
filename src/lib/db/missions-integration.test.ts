/**
 * Mission lifecycle integration tests: the real service against real Postgres.
 *
 * Proves the mission tables and the mission service agree: the plan opens on
 * the right working day, a still-open mission expires when the next opens, a
 * submission lands with its five day review deadline, and auto accept only ever
 * writes `auto_accepted`.
 */

import { strict as assert } from "node:assert";
import { after, before, describe, it } from "node:test";

import { addDays } from "../domain/calendar.ts";
import { syncAndReadMission, submitMission } from "../services/missions.ts";
import { createTestDb, type TestDb } from "./harness.ts";
import {
  createSqlMissionRepository,
  seedMissions,
} from "./sql-mission-repo.ts";
import { seedLearner, seedProgramme } from "./sql-lesson-repo.ts";

let t: TestDb;
let mobileCounter = 200;

before(async () => {
  t = await createTestDb();
});

after(async () => {
  if (t) await t.close();
});

async function setup() {
  const seeded = await seedProgramme(t, { DailyChallengeSize: 4, questionCount: 8, topicCount: 4 });
  const missionIds = await seedMissions(t, seeded.programmeId, seeded.topicIds, 3);
  mobileCounter += 1;
  const learner = await seedLearner(t, {
    orgId: seeded.orgId,
    cohortId: seeded.cohortId,
    programmeId: seeded.programmeId,
    mobile: `+96650002${mobileCounter}`,
  });
  return { ...seeded, ...learner, missionIds, repo: createSqlMissionRepository(t) };
}

const DAY_ONE = new Date(Date.UTC(2026, 0, 5)); // Monday 5 January 2026

describe("integration: missions open on the plan (5.5.11)", () => {
  it("opens nothing before working day two", async () => {
    const s = await setup();
    const view = await syncAndReadMission(s.repo, s.learnerId, DAY_ONE);
    assert.equal(view.kind, "none_due");
    if (view.kind !== "none_due") return;
    assert.ok(view.nextOpensOn, "the next mission day is told to the learner");
  });

  it("opens mission one on working day two", async () => {
    const s = await setup();
    const view = await syncAndReadMission(s.repo, s.learnerId, addDays(DAY_ONE, 1));
    assert.equal(view.kind, "open");
    if (view.kind !== "open") return;
    assert.equal(view.mission.title, "Mission 1");

    const rows = await t.sql<{ mission_id: string; status: string }>(
      "select mission_id, status from learner_missions where learner_id = $1",
      [s.learnerId],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.status, "open");
  });

  it("expires the open mission when the next opens (5.5.7)", async () => {
    const s = await setup();
    await syncAndReadMission(s.repo, s.learnerId, addDays(DAY_ONE, 1)); // mission 1
    await syncAndReadMission(s.repo, s.learnerId, addDays(DAY_ONE, 4)); // mission 2

    const rows = await t.sql<{ status: string }>(
      "select status from learner_missions where learner_id = $1 order by opened_on",
      [s.learnerId],
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.status, "expired", "the old mission expires");
    assert.equal(rows[1]?.status, "open");
    assert.equal(
      rows.filter((r) => r.status === "open").length,
      1,
      "never two open",
    );
  });

  it("is idempotent within a day", async () => {
    const s = await setup();
    const day2 = addDays(DAY_ONE, 1);
    await syncAndReadMission(s.repo, s.learnerId, day2);
    await syncAndReadMission(s.repo, s.learnerId, day2);
    const rows = await t.sql("select 1 from learner_missions where learner_id = $1", [
      s.learnerId,
    ]);
    assert.equal(rows.length, 1);
  });

  it("respects the three mission cap of a ten working day programme", async () => {
    const s = await setup();
    for (const offset of [1, 4, 7, 10, 13, 16]) {
      await syncAndReadMission(s.repo, s.learnerId, addDays(DAY_ONE, offset));
    }
    const rows = await t.sql(
      "select 1 from learner_missions where learner_id = $1",
      [s.learnerId],
    );
    assert.ok(rows.length <= 3, `opened ${rows.length}`);
  });
});

describe("integration: submission lands with its review deadline (6.6)", () => {
  async function withOpenMission() {
    const s = await setup();
    const day2 = addDays(DAY_ONE, 1);
    const view = await syncAndReadMission(s.repo, s.learnerId, day2);
    if (view.kind !== "open") {
      throw new Error("Mission did not open; the plan or the window is wrong");
    }
    return { s, row: view.rowId, day2 };
  }

  it("accepts valid evidence and records a review deadline five days out", async () => {
    const { s, row, day2 } = await withOpenMission();
    const result = await submitMission(s.repo, {
      learnerId: s.learnerId,
      missionRowId: row,
      caption: "I checked the shelf edge and found two gaps at the bottom shelf.",
      photoPath: null,
      now: day2,
    });
    assert.equal(result.kind, "accepted");
    if (result.kind !== "accepted") return;

    const subs = await t.sql<{ status: string; review_due_at: unknown }>(
      "select status, review_due_at from mission_submissions where learner_id = $1",
      [s.learnerId],
    );
    assert.equal(subs.length, 1);
    assert.equal(subs[0]?.status, "submitted");
    const due = new Date(String(subs[0]?.review_due_at));
    const hours = (due.getTime() - day2.getTime()) / 3_600_000;
    assert.equal(hours, 5 * 24, "the review deadline is exactly five days out");
  });

  it("refuses after the window closes", async () => {
    const { s, row, day2 } = await withOpenMission();
    const late = new Date(day2.getTime() + 73 * 3_600_000);
    const result = await submitMission(s.repo, {
      learnerId: s.learnerId,
      missionRowId: row,
      caption: "I checked the shelf edge and found two gaps at the bottom shelf.",
      photoPath: null,
      now: late,
    });
    assert.equal(result.kind, "rejected");
    if (result.kind !== "rejected") return;
    assert.ok(result.validation.errors.some((e) => e.includes("closed")));
  });

  it("refuses a second submission of the same mission", async () => {
    const { s, row, day2 } = await withOpenMission();
    const input = {
      learnerId: s.learnerId,
      missionRowId: row,
      caption: "I checked the shelf edge and found two gaps at the bottom shelf.",
      photoPath: null,
      now: day2,
    };
    const first = await submitMission(s.repo, input);
    assert.equal(first.kind, "accepted");
    const second = await submitMission(s.repo, input);
    assert.equal(second.kind, "rejected");
  });
});

describe("integration: auto accept writes its own status (6.7, 5.1.7)", () => {
  it("only auto accepts submissions past their deadline", async () => {
    const s = await setup();
    const day2 = addDays(DAY_ONE, 1);
    const view = await syncAndReadMission(s.repo, s.learnerId, day2);
    if (view.kind !== "open") return assert.fail("mission did not open");

    await submitMission(s.repo, {
      learnerId: s.learnerId,
      missionRowId: view.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom shelf.",
      photoPath: null,
      now: day2,
    });

    // The database is shared across tests, and auto accept is global in
    // production too, so what matters is this submission, not the world count.
    const mineB = await t.sql<{ id: string; status: string }>(
      "select id, status from mission_submissions where learner_id = $1",
      [s.learnerId],
    );
    assert.equal(mineB.length, 1);

    // Before the deadline: nothing changes for this submission.
    const before = await s.repo.autoAcceptOverdue(addDays(day2, 4));
    assert.equal(before, 0);
    const stillSubmitted = await t.sql<{ status: string }>(
      "select status from mission_submissions where id = $1",
      [mineB[0]!.id],
    );
    assert.equal(stillSubmitted[0]?.status, "submitted");

    // A day past the five day deadline: it auto accepts.
    await s.repo.autoAcceptOverdue(addDays(day2, 6));
    const mineA = await t.sql<{ status: string }>(
      "select status from mission_submissions where id = $1",
      [mineB[0]!.id],
    );
    assert.equal(mineA[0]?.status, "auto_accepted");
  });

  it("a second run is idempotent and changes nothing", async () => {
    const s = await setup();
    const day2 = addDays(DAY_ONE, 1);
    const view = await syncAndReadMission(s.repo, s.learnerId, day2);
    if (view.kind !== "open") return assert.fail("mission did not open");

    await submitMission(s.repo, {
      learnerId: s.learnerId,
      missionRowId: view.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom shelf.",
      photoPath: null,
      now: day2,
    });

    await s.repo.autoAcceptOverdue(addDays(day2, 6));
    const again = await s.repo.autoAcceptOverdue(addDays(day2, 10));
    assert.equal(again, 0, "nothing left to auto accept");
  });

  it("never rewrites a reviewed submission", async () => {
    const s = await setup();
    const day2 = addDays(DAY_ONE, 1);
    const view = await syncAndReadMission(s.repo, s.learnerId, day2);
    if (view.kind !== "open") return assert.fail("mission did not open");

    const result = await submitMission(s.repo, {
      learnerId: s.learnerId,
      missionRowId: view.rowId,
      caption: "I checked the shelf edge and found two gaps at the bottom shelf.",
      photoPath: null,
      now: day2,
    });
    if (result.kind !== "accepted") return assert.fail("submission failed");

    // A reviewer accepts it by hand before the deadline.
    await t.sql(
      `update mission_submissions set status = 'reviewed', reviewed_at = now()
       where id = $1`,
      [result.submission.id],
    );

    const accepted = await s.repo.autoAcceptOverdue(addDays(day2, 10));
    assert.equal(accepted, 0);

    const subs = await t.sql<{ status: string }>(
      "select status from mission_submissions where id = $1",
      [result.submission.id],
    );
    assert.equal(subs[0]?.status, "reviewed", "auto accept must not downgrade a review");
  });
});
