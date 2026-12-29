/**
 * Schema tests. These apply the real migration files to a real Postgres and
 * assert on the result.
 */

import { strict as assert } from "node:assert";
import { after, before, describe, it } from "node:test";

import { createTestDb, type TestDb } from "./harness.ts";

let t: TestDb;

before(async () => {
  t = await createTestDb();
});

after(async () => {
  if (t) await t.close();
});

describe("schema: the migrations apply cleanly", () => {
  it("creates every table named in specification 4.2", async () => {
    const rows = await t.sql<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' order by tablename",
    );
    const tables = rows.map((r) => r.tablename);

    const expected = [
      "admins",
      "ai_calls",
      "attempts",
      "audit_log",
      "author_org_grants",
      "badges",
      "DailyChallenge_items",
      "DailyChallenges",
      "claim_card_exports",
      "coach_threads",
      "cohort_locations",
      "cohorts",
      "dpa_records",
      "enrolments",
      "followups",
      "leaderboard_optouts",
      "learner_badges",
      "learner_locations",
      "learner_missions",
      "learners",
      "locations",
      "mission_submissions",
      "missions",
      "nightly_summary",
      "notification_log",
      "org_contacts",
      "organisations",
      "points_ledger",
      "programme_reviews",
      "programmes",
      "push_subscriptions",
      "question_states",
      "questions",
      "reflections",
      "streaks",
      "teaching_cards",
      "topic_boosts",
      "topics",
    ];
    for (const name of expected) {
      assert.ok(tables.includes(name), `missing table: ${name}`);
    }
  });

  it("creates the enums the model depends on", async () => {
    const rows = await t.sql<{ typname: string }>(
      "select typname from pg_type where typtype = 'e' order by typname",
    );
    const enums = rows.map((r) => r.typname);
    for (const name of [
      "cohort_mode",
      "confidence_level",
      "evidence_type",
      "interval_profile",
      "ledger_source",
      "mission_row_status",
      "submission_status",
    ]) {
      assert.ok(enums.includes(name), `missing enum: ${name}`);
    }
  });

  it("seeds the eight badges", async () => {
    const rows = await t.sql<{ n: number }>("select count(*)::int as n from badges");
    assert.equal(rows[0]?.n, 8);
  });

  it("has row level security enabled and forced on every table", async () => {
    const rows = await t.sql<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`,
    );
    for (const r of rows) {
      assert.equal(r.relrowsecurity, true, `RLS not enabled on ${r.relname}`);
      assert.equal(r.relforcerowsecurity, true, `RLS not forced on ${r.relname}`);
    }
  });
});

describe("schema: constraints that encode specification rules", () => {
  it("refuses a private programme with no owner (4.2)", async () => {
    await assert.rejects(
      () =>
        t.sql(
          `insert into programmes (name, "DailyChallenge_size", length_days, max_missions, visibility)
           values ('Bad', 8, 10, 3, 'private')`,
        ),
      /programmes_private_needs_owner/,
    );
  });

  it("refuses a DailyChallenge size outside four to twenty", async () => {
    await assert.rejects(
      () =>
        t.sql(
          `insert into programmes (name, "DailyChallenge_size", length_days, max_missions)
           values ('Bad', 99, 10, 3)`,
        ),
      /burst_size/,
    );
  });

  it("refuses a taught exposure and a practice attempt at once (G-05)", async () => {
    // Build the minimum graph the constraint needs.
    const [org] = await t.sql<{ id: string }>(
      `insert into organisations (name, contract_start, contract_end)
       values ('Ck Ltd', '2026-01-01', '2027-01-01') returning id`,
    );
    const [prog] = await t.sql<{ id: string }>(
      `insert into programmes (name, "DailyChallenge_size", length_days, max_missions, status)
       values ('Ck Prog', 8, 10, 3, 'published') returning id`,
    );
    const [topic] = await t.sql<{ id: string }>(
      `insert into topics (programme_id, name) values ('${prog!.id}', 'T1') returning id`,
    );
    const [q] = await t.sql<{ id: string }>(
      `insert into questions (programme_id, topic_id, stem, options, correct_index, explanation, difficulty, status)
       values ('${prog!.id}', '${topic!.id}', 'Stem?', '["a","b","c"]'::jsonb, 0, 'Because.', 1, 'published')
       returning id`,
    );
    const [learner] = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name)
       values ('${org!.id}', '+966500000001', 'Test Learner') returning id`,
    );
    const [DailyChallenge] = await t.sql<{ id: string }>(
      `insert into "DailyChallenges" (learner_id, local_date) values ('${learner!.id}', '2026-01-05') returning id`,
    );

    await assert.rejects(
      () =>
        t.sql(
          `insert into attempts
             (learner_id, "DailyChallenge_id", question_id, confidence, answered_index, correct, is_taught_exposure, is_practice)
           values ('${learner!.id}', '${DailyChallenge!.id}', '${q!.id}', 'certain', 0, true, true, true)`,
        ),
      /attempts_flags_exclusive/,
    );
  });

  it("allows a normal review attempt, which is neither taught nor practice", async () => {
    const [learner] = await t.sql<{ id: string }>(
      "select id from learners where mobile_e164 = '+966500000001'",
    );
    const [DailyChallenge] = await t.sql<{ id: string }>(
      `select id from "DailyChallenges" where learner_id = '${learner!.id}' limit 1`,
    );
    const [q] = await t.sql<{ id: string }>("select id from questions limit 1");

    const rows = await t.sql<{ id: string }>(
      `insert into attempts
         (learner_id, "DailyChallenge_id", question_id, confidence, answered_index, correct)
       values ('${learner!.id}', '${DailyChallenge!.id}', '${q!.id}', 'certain', 0, true)
       returning id`,
    );
    assert.equal(rows.length, 1);
  });

  it("refuses two DailyChallenges for one learner on the same local date (AC-07)", async () => {
    const [learner] = await t.sql<{ id: string }>(
      "select id from learners limit 1",
    );
    await assert.rejects(
      () =>
        t.sql(
          `insert into "DailyChallenges" (learner_id, local_date, programme_id)
           select learner_id, local_date, programme_id
           from "DailyChallenges" where learner_id = '${learner!.id}' limit 1`,
        ),
      /bursts_unique_per_day_programme/,
    );
  });

  it("refuses two open missions for one learner (5.5.7)", async () => {
    const [org] = await t.sql<{ id: string }>("select id from organisations limit 1");
    const [prog] = await t.sql<{ id: string }>("select id from programmes limit 1");
    const [topic] = await t.sql<{ id: string }>("select id from topics limit 1");
    const [learner] = await t.sql<{ id: string }>("select id from learners limit 1");
    const [cohort] = await t.sql<{ id: string }>(
      `insert into cohorts (org_id, programme_id, mode, start_date, end_date, window_start, window_end)
       values ('${org!.id}', '${prog!.id}', 'reinforcement', '2026-01-05', '2026-01-16', '2026-01-05', '2026-01-20')
       returning id`,
    );
    const [enrolment] = await t.sql<{ id: string }>(
      `insert into enrolments (cohort_id, programme_id, learner_id)
       values ('${cohort!.id}', '${prog!.id}', '${learner!.id}') returning id`,
    );
    const [m1] = await t.sql<{ id: string }>(
      `insert into missions (programme_id, topic_id, title, brief, why, done_criteria, evidence_type)
       values ('${prog!.id}', '${topic!.id}', 'M1', 'Do it', 'Why', 'Done', 'text_only') returning id`,
    );
    const [m2] = await t.sql<{ id: string }>(
      `insert into missions (programme_id, topic_id, title, brief, why, done_criteria, evidence_type)
       values ('${prog!.id}', '${topic!.id}', 'M2', 'Do it', 'Why', 'Done', 'text_only') returning id`,
    );

    await t.sql(
      `insert into learner_missions (enrolment_id, mission_id, learner_id, opened_on, due_at)
       values ('${enrolment!.id}', '${m1!.id}', '${learner!.id}', '2026-01-06', '2026-01-09T00:00:00Z')`,
    );

    await assert.rejects(
      () =>
        t.sql(
          `insert into learner_missions (enrolment_id, mission_id, learner_id, opened_on, due_at)
           values ('${enrolment!.id}', '${m2!.id}', '${learner!.id}', '2026-01-09', '2026-01-12T00:00:00Z')`,
        ),
      /learner_missions_one_open/,
    );
  });

  it("refuses a second live enrolment on the same programme (AC-64)", async () => {
    const [learner] = await t.sql<{ id: string }>("select id from learners limit 1");
    const [prog] = await t.sql<{ id: string }>("select id from programmes limit 1");
    const [org] = await t.sql<{ id: string }>("select id from organisations limit 1");

    // A second cohort on the same programme, so the cohort level unique
    // constraint cannot be the thing that fires. What must fire is the
    // programme level rule: one live enrolment per learner per programme.
    const [second] = await t.sql<{ id: string }>(
      `insert into cohorts (org_id, programme_id, mode, start_date, end_date, window_start, window_end)
       values ('${org!.id}', '${prog!.id}', 'reinforcement', '2026-02-02', '2026-02-13', '2026-02-02', '2026-02-17')
       returning id`,
    );

    let message = "";
    try {
      await t.sql(
        `insert into enrolments (cohort_id, programme_id, learner_id)
         values ('${second!.id}', '${prog!.id}', '${learner!.id}')`,
      );
    } catch (e) {
      message = (e as Error).message;
    }
    assert.equal(
      message.includes("enrolments_one_live_per_programme"),
      true,
      message || "the second live enrolment was allowed",
    );
  });

  it("allows a released number to be reused, but not a live duplicate (4.4)", async () => {
    const [org] = await t.sql<{ id: string }>("select id from organisations limit 1");
    await t.sql(
      `insert into learners (org_id, mobile_e164, full_name, released_at)
       values ('${org!.id}', '+966500000009', 'Released Person', now())`,
    );
    const rows = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name)
       values ('${org!.id}', '+966500000009', 'New Person') returning id`,
    );
    assert.equal(rows.length, 1, "a released number may be reused");

    await assert.rejects(
      () =>
        t.sql(
          `insert into learners (org_id, mobile_e164, full_name)
           values ('${org!.id}', '+966500000009', 'Third Person')`,
        ),
      /learners_mobile_live_unique/,
    );
  });

  it("refuses a duplicate award for the same source (AC-41, AC-40)", async () => {
    const [learner] = await t.sql<{ id: string }>("select id from learners limit 1");
    const [q] = await t.sql<{ id: string }>("select id from questions limit 1");
    await t.sql(
      `insert into points_ledger (learner_id, source_type, source_id, base_points)
       values ('${learner!.id}', 'correct', '${q!.id}', 10)`,
    );
    await assert.rejects(
      () =>
        t.sql(
          `insert into points_ledger (learner_id, source_type, source_id, base_points)
           values ('${learner!.id}', 'correct', '${q!.id}', 10)`,
        ),
      /points_ledger_unique_award/,
    );
  });

  it("refuses a badge scope key that is not a known form (8.2)", async () => {
    const [learner] = await t.sql<{ id: string }>("select id from learners limit 1");
    await assert.rejects(
      () =>
        t.sql(
          `insert into learner_badges (learner_id, badge_code, scope_key)
           values ('${learner!.id}', 'first_burst', 'nonsense:1')`,
        ),
      /learner_badges_scope_form/,
    );
  });

  it("accepts the three documented scope forms", async () => {
    const [learner] = await t.sql<{ id: string }>("select id from learners limit 1");
    await t.sql(
      `insert into learner_badges (learner_id, badge_code, scope_key) values
         ('${learner!.id}', 'first_burst', 'lifetime'),
         ('${learner!.id}', 'perfect_week', 'week:2026-01-05'),
         ('${learner!.id}', 'programme_complete', 'programme:abc')`,
    );
    const rows = await t.sql<{ n: number }>(
      `select count(*)::int as n from learner_badges where learner_id = '${learner!.id}'`,
    );
    assert.equal(rows[0]?.n, 3);
  });

  it("refuses a notification with no recipient (4.2)", async () => {
    await assert.rejects(
      () =>
        t.sql(
          `insert into notification_log (recipient_kind, type, scheduled_for)
           values ('learner', 'digest', now())`,
        ),
      /notification_log_recipient/,
    );
  });
});
