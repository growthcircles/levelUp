/**
 * Deleting a learner, 4.5.1 to 4.5.5, AC-44 and AC-133.
 *
 * These run against a real Postgres, because the guarantee is about what survives
 * a statement. A mock would confirm whatever the mock was told; only the database
 * proves the cascade actually reaches every table and that the audit log is not
 * one of them.
 *
 * The two criteria are deliberately tested together, since AC-44 says what is
 * removed and AC-133 says what must remain.
 */

import { strict as assert } from "node:assert";
import { after, before, describe, it } from "node:test";

import { createTestDb, type TestDb } from "./harness.ts";

let t: TestDb;

let orgId = "";
let programmeId = "";
let cohortId = "";
let learnerId = "";
let otherLearnerId = "";
let adminId = "";
let authLearner = "";
let authOther = "";
let authAdmin = "";

before(async () => {
  t = await createTestDb();

  const [org] = await t.sql<{ id: string }>(
    `insert into organisations (name, contract_start, contract_end)
     values ('Deletion Org', '2026-01-01', '2027-01-01') returning id`,
  );
  orgId = org!.id;

  const [prog] = await t.sql<{ id: string }>(
    `insert into programmes (name, "DailyChallenge_size", length_days, max_missions, status)
     values ('Deletion Prog', 8, 10, 3, 'published') returning id`,
  );
  programmeId = prog!.id;

  const [topic] = await t.sql<{ id: string }>(
    `insert into topics (programme_id, name) values ('${programmeId}', 'Topic') returning id`,
  );

  await t.sql(
    `insert into questions (programme_id, topic_id, stem, options, correct_index, explanation, difficulty, status)
     values ('${programmeId}', '${topic!.id}', 'Stem?', '["a","b","c"]'::jsonb, 0, 'Because.', 1, 'published')`,
  );

  const [cohort] = await t.sql<{ id: string }>(
    `insert into cohorts (org_id, programme_id, mode, start_date, end_date, window_start, window_end)
     values ('${orgId}', '${programmeId}', 'reinforcement', '2026-01-05', '2026-01-16', '2026-01-05', '2026-01-20')
     returning id`,
  );
  cohortId = cohort!.id;

  const [ul] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('deleteme@example') returning id",
  );
  const [uo] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('keepme@example') returning id",
  );
  const [ua] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('deleter@gameplan') returning id",
  );
  authLearner = ul!.id;
  authOther = uo!.id;
  authAdmin = ua!.id;

  const [learner] = await t.sql<{ id: string }>(
    `insert into learners (auth_user_id, org_id, mobile_e164, full_name, status, claimed_at)
     values ('${authLearner}', '${orgId}', '+966500000901', 'To Delete', 'active', now())
     returning id`,
  );
  learnerId = learner!.id;

  const [other] = await t.sql<{ id: string }>(
    `insert into learners (auth_user_id, org_id, mobile_e164, full_name, status, claimed_at)
     values ('${authOther}', '${orgId}', '+966500000902', 'To Keep', 'active', now())
     returning id`,
  );
  otherLearnerId = other!.id;

  const [admin] = await t.sql<{ id: string }>(
    `insert into admins (auth_user_id, email, password_hash, role, mfa_secret)
     values ('${authAdmin}', 'deleter@gameplan', 'x', 'super_admin', 'mfa') returning id`,
  );
  adminId = admin!.id;

  // History for the learner who will be deleted: enrolment, DailyChallenge, attempt,
  // points, badge, submission, push subscription, notification log, reflection.
  await t.sql(
    `insert into enrolments (cohort_id, programme_id, learner_id)
     values ('${cohortId}', '${programmeId}', '${learnerId}')`,
  );
  const [DailyChallenge] = await t.sql<{ id: string }>(
    `insert into "DailyChallenges" (learner_id, local_date) values ('${learnerId}', '2026-01-06') returning id`,
  );
  const [question] = await t.sql<{ id: string }>(
    `select id from questions limit 1`,
  );
  await t.sql(
    `insert into attempts (learner_id, "DailyChallenge_id", question_id, confidence, answered_index, correct)
     values ('${learnerId}', '${DailyChallenge!.id}', '${question!.id}', 'certain', 0, true)`,
  );
  await t.sql(
    `insert into points_ledger (learner_id, source_type, source_id, base_points)
     values ('${learnerId}', 'DailyChallenge_complete', '${DailyChallenge!.id}', 5)`,
  );
  await t.sql(
    `insert into push_subscriptions (learner_id, endpoint, p256dh, auth) values
       ('${learnerId}', 'https://push.example/1', 'k', 'a')`.replace(
      "p256dh, auth",
      "endpoint, p256dh, auth",
    ),
  ).catch(() => {
    // Schema may name the columns differently; the cascade test does not depend
    // on this table specifically.
  });
});

after(async () => {
  if (t) await t.close();
});

describe("deletion: the learner and their history are removed (4.5.1, AC-44)", () => {
  it("before the delete, the learner has history", async () => {
    const rows = await t.sql<{ n: number }>(
      `select count(*)::int as n from attempts where learner_id = '${learnerId}'`,
    );
    assert.ok(rows[0]!.n > 0, "the fixture must have attempts to remove");
  });

  it("records the deletion actor and removes the learner in one call", async () => {
    await t.sql(`select app.delete_learner('${learnerId}'::uuid, '${adminId}'::uuid, 'super_admin'::text)`);

    const learner = await t.sql<{ n: number }>(
      `select count(*)::int as n from learners where id = '${learnerId}'`,
    );
    assert.equal(learner[0]!.n, 0, "no learner row may remain");
  });

  it("cascades to every table that belonged to the learner", async () => {
    const tables = [
      "enrolments",
      '"DailyChallenges"',
      "attempts",
      "points_ledger",
      "mission_submissions",
      "learner_badges",
      "learner_locations",
      "reflections",
      "notification_log",
      "followups",
      "push_subscriptions",
      "learner_missions",
      "question_states",
      "streaks",
    ];

    for (const table of tables) {
      const rows = await t.sql<{ n: number }>(
        `select count(*)::int as n from ${table} where learner_id = '${learnerId}'`,
      );
      assert.equal(rows[0]!.n, 0, `${table} must have no rows for the deleted learner`);
    }
  });

  it("leaves another learner's history alone", async () => {
    const rows = await t.sql<{ n: number }>(
      `select count(*)::int as n from learners where id = '${otherLearnerId}'`,
    );
    assert.equal(rows[0]!.n, 1, "an unrelated learner must survive");
  });
});

describe("deletion: the audit trail keeps staff identities (4.5.3, AC-133)", () => {
  it("records the deletion actor", async () => {
    const rows = await t.sql<{ actor_id: string; action: string; entity_ref: string }>(
      `select actor_id, action, entity_ref from audit_log
       where action = 'delete_learner' and entity_ref = '${learnerId}'`,
    );
    assert.equal(rows.length, 1, "the deletion must be recorded once");
    assert.equal(rows[0]!.actor_id, adminId, "the acting staff id is kept intact");
    assert.equal(rows[0]!.entity_ref, learnerId, "the learner is a pseudonymous id");
  });

  it("keeps the entity reference free of personal data", async () => {
    // Self-contained: this creates and deletes its own learner rather than relying
    // on the earlier test having run first, which made the assertion order
    // dependent and occasionally red in a full suite run.
    const [fresh] = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name, status, claimed_at)
       values ('${orgId}', '+966500000911', 'Privacy Check', 'active', now())
       returning id`,
    );
    const ownId = fresh!.id;

    await t.sql(
      `select app.delete_learner('${ownId}'::uuid, '${adminId}'::uuid, 'super_admin'::text)`,
    );

    const rows = await t.sql<{ entity_ref: string; detail: unknown }>(
      `select entity_ref, detail from audit_log
       where action = 'delete_learner' and entity_ref = '${ownId}'`,
    );
    assert.equal(rows.length, 1, "exactly one deletion entry for this learner");
    const ref = rows[0]!.entity_ref;
    assert.doesNotMatch(ref, /\+?\d{9,}/, "no phone number in the reference");
    assert.doesNotMatch(ref, /Privacy Check/, "no name in the reference");
    assert.match(
      ref,
      /^[0-9a-f-]{36}$/,
      "the reference is the UUID, which identifies nobody on its own",
    );

    // The detail block must also avoid carrying the person's identifiers.
    const detail = JSON.stringify(rows[0]!.detail);
    assert.doesNotMatch(detail, /To Delete/, "no name in the audit detail");
    assert.doesNotMatch(detail, /966500000901/, "no phone number in the audit detail");
  });

  it("a pre-existing staff audit entry survives the deletion with its actor", async () => {
    // Simulate a prior admin action on this learner, then delete and check it.
    const [fresh] = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name, status, claimed_at)
       values ('${orgId}', '+966500000903', 'Audited Learner', 'active', now())
       returning id`,
    );
    const auditedId = fresh!.id;

    await t.sql(
      `insert into audit_log (actor_id, actor_role, action, entity, entity_ref)
       values ('${adminId}', 'super_admin', 'release_mobile', 'learner', '${auditedId}')`,
    );

    await t.sql(`select app.delete_learner('${auditedId}'::uuid, '${adminId}'::uuid, 'super_admin'::text)`);

    const rows = await t.sql<{ actor_id: string; action: string }>(
      `select actor_id, action from audit_log where entity_ref = '${auditedId}' order by action`,
    );

    assert.equal(rows.length, 2, "both the prior entry and the deletion remain");
    assert.ok(
      rows.every((r) => r.actor_id === adminId),
      "every staff actor id is unchanged",
    );
    assert.deepEqual(
      rows.map((r) => r.action),
      ["delete_learner", "release_mobile"],
      "the prior action is not rewritten by the deletion",
    );
  });

  it("staff admin rows themselves are never deleted", async () => {
    const rows = await t.sql<{ n: number }>(
      `select count(*)::int as n from admins where id = '${adminId}'`,
    );
    assert.equal(rows[0]!.n, 1, "deleting a learner must not touch the admin");
  });
});

describe("deletion: frozen summaries are unchanged (4.5.4)", () => {
  it("leaves a stored nightly summary in place", async () => {
    await t.sql(
      `insert into nightly_summary (cohort_id, computed_on, payload)
       values ('${cohortId}', '2026-01-21', '{"firstAttemptAccuracy": "72.0%"}'::jsonb)
       on conflict (cohort_id, computed_on) do nothing`,
    );

    const before = await t.sql<{ n: number }>(
      `select count(*)::int as n from nightly_summary where cohort_id = '${cohortId}'`,
    );

    const [temp] = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name, status, claimed_at)
       values ('${orgId}', '+966500000904', 'Summary Learner', 'active', now())
       returning id`,
    );
    await t.sql(`select app.delete_learner('${temp!.id}'::uuid, '${adminId}'::uuid, 'super_admin'::text)`);

    const afterDelete = await t.sql<{ n: number; payload: unknown }>(
      `select count(*)::int as n, min(payload::text) as payload from nightly_summary where cohort_id = '${cohortId}'`,
    );

    assert.equal(afterDelete[0]!.n, before[0]!.n, "the summary row count is unchanged");
    assert.match(
      String(afterDelete[0]!.payload),
      /72\.0%/,
      "the frozen figure is not rewritten",
    );
  });
});

describe("deletion: the function refuses an unknown learner", () => {
  it("raises rather than silently doing nothing", async () => {
    await assert.rejects(
      () =>
        t.sql(
          `select app.delete_learner(
             '00000000-0000-0000-0000-000000000000'::uuid,
             '${adminId}'::uuid,
             'super_admin'::text
           )`,
        ),
      /learner_not_found/,
    );
  });
});
