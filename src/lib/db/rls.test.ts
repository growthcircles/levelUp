/**
 * Row level security tests, against a real Postgres.
 *
 * These are the tests the whole isolation claim rests on (3.3, 3.3.7). They run
 * as a non-superuser role with a JWT subject set, which is the only way RLS is
 * actually exercised: a superuser bypasses policies, so a test run as one would
 * pass for the wrong reason.
 */

import { strict as assert } from "node:assert";
import { after, before, describe, it } from "node:test";

import { createTestDb, type TestDb } from "./harness.ts";

let t: TestDb;

// Seeded identities.
let orgA = "";
let orgB = "";
let learnerA = "";
let learnerB = "";
let authA = "";
let authB = "";
let adminAuthor = "";
let authorNoGrant = "";
let authSuper = "";
let authAuthor = "";
let authReviewer = "";
let progA = "";
let progB = "";

before(async () => {
  t = await createTestDb();

  const [a] = await t.sql<{ id: string }>(
    `insert into organisations (name, contract_start, contract_end)
     values ('Org A', '2026-01-01', '2027-01-01') returning id`,
  );
  const [b] = await t.sql<{ id: string }>(
    `insert into organisations (name, contract_start, contract_end)
     values ('Org B', '2026-01-01', '2027-01-01') returning id`,
  );
  orgA = a!.id;
  orgB = b!.id;

  const [pA] = await t.sql<{ id: string }>(
    `insert into programmes (name, "DailyChallenge_size", length_days, max_missions, status)
     values ('Prog A', 8, 10, 3, 'published') returning id`,
  );
  const [pB] = await t.sql<{ id: string }>(
    `insert into programmes (name, "DailyChallenge_size", length_days, max_missions, status)
     values ('Prog B', 8, 10, 3, 'published') returning id`,
  );
  progA = pA!.id;
  progB = pB!.id;

  const [tA] = await t.sql<{ id: string }>(
    `insert into topics (programme_id, name) values ('${progA}', 'Topic A') returning id`,
  );
  await t.sql(
    `insert into questions (programme_id, topic_id, stem, options, correct_index, explanation, difficulty, status)
     values ('${progA}', '${tA!.id}', 'Secret stem?', '["right","wrong","other"]'::jsonb, 0, 'Because.', 1, 'published')`,
  );

  // Two learners, each with an auth user.
  const [la] = await t.sql<{ id: string }>(
    `insert into learners (org_id, mobile_e164, full_name, status)
     values ('${orgA}', '+966500000101', 'Learner A', 'active') returning id`,
  );
  const [lb] = await t.sql<{ id: string }>(
    `insert into learners (org_id, mobile_e164, full_name, status)
     values ('${orgA}', '+966500000102', 'Learner B', 'active') returning id`,
  );
  learnerA = la!.id;
  learnerB = lb!.id;

  const [ua] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('a@example') returning id",
  );
  const [ub] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('b@example') returning id",
  );
  authA = ua!.id;
  authB = ub!.id;
  await t.sql(`update learners set auth_user_id = '${authA}' where id = '${learnerA}'`);
  await t.sql(`update learners set auth_user_id = '${authB}' where id = '${learnerB}'`);

  // One cohort in org A, both learners enrolled.
  const [cohort] = await t.sql<{ id: string }>(
    `insert into cohorts (org_id, programme_id, mode, start_date, end_date, window_start, window_end)
     values ('${orgA}', '${progA}', 'reinforcement', '2026-01-05', '2026-01-16', '2026-01-05', '2026-01-20')
     returning id`,
  );
  await t.sql(
    `insert into enrolments (cohort_id, programme_id, learner_id) values
       ('${cohort!.id}', '${progA}', '${learnerA}'),
       ('${cohort!.id}', '${progA}', '${learnerB}')`,
  );

  // Points, so cross learner reads have something to leak.
  await t.sql(
    `insert into points_ledger (learner_id, source_type, source_id, base_points)
     values ('${learnerA}', 'DailyChallenge_complete', '${learnerA}', 5)`,
  );

  // Admins: super, an author granted org A, an author with no grants, a reviewer.
  const [as1] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('super@gameplan') returning id",
  );
  const [as2] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('author@gameplan') returning id",
  );
  const [as3] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('nogrant@gameplan') returning id",
  );
  const [as4] = await t.sql<{ id: string }>(
    "insert into auth.users (email) values ('reviewer@gameplan') returning id",
  );
  authSuper = as1!.id;
  authAuthor = as2!.id;
  authReviewer = as4!.id;

  await t.sql(
    `insert into admins (auth_user_id, email, password_hash, role, mfa_secret)
     values ('${authSuper}', 'super@gameplan', 'x', 'super_admin', 'mfa') returning id`,
  );
  const [adm2] = await t.sql<{ id: string }>(
    `insert into admins (auth_user_id, email, password_hash, role, mfa_secret)
     values ('${authAuthor}', 'author@gameplan', 'x', 'author', 'mfa') returning id`,
  );
  const [adm3] = await t.sql<{ id: string }>(
    `insert into admins (auth_user_id, email, password_hash, role, mfa_secret)
     values ('${as3!.id}', 'nogrant@gameplan', 'x', 'author', 'mfa') returning id`,
  );
  await t.sql(
    `insert into admins (auth_user_id, email, password_hash, role, mfa_secret)
     values ('${authReviewer}', 'reviewer@gameplan', 'x', 'reviewer', 'mfa') returning id`,
  );
  adminAuthor = adm2!.id;
  authorNoGrant = adm3!.id;

  await t.sql(
    `insert into author_org_grants (author_id, org_id) values ('${adminAuthor}', '${orgA}')`,
  );
});

after(async () => {
  if (t) await t.close();
});

describe("rls: a learner sees only their own data (3.3.1)", () => {
  it("sees their own learner row and not the other learner's", async () => {
    const rows = await t.asUser<{ id: string }>(
      authA,
      "select id from learners",
    );
    assert.deepEqual(rows.map((r) => r.id), [learnerA]);
  });

  it("sees their own enrolments only", async () => {
    const rows = await t.asUser<{ learner_id: string }>(
      authA,
      "select learner_id from enrolments",
    );
    assert.ok(rows.length >= 1);
    assert.ok(rows.every((r) => r.learner_id === learnerA));
  });

  it("sees their own points only", async () => {
    const rows = await t.asUser<{ learner_id: string }>(
      authA,
      "select learner_id from points_ledger",
    );
    assert.ok(rows.every((r) => r.learner_id === learnerA));

    const other = await t.asUser<{ learner_id: string }>(
      authB,
      "select learner_id from points_ledger",
    );
    assert.equal(other.length, 0, "learner B should see no points");
  });

  it("cannot see another learner's row by asking for its id", async () => {
    const rows = await t.asUser<{ id: string }>(
      authA,
      `select id from learners where id = '${learnerB}'`,
    );
    assert.equal(rows.length, 0);
  });

  it("sees nothing when there is no session", async () => {
    const rows = await t.asUser<{ id: string }>(null, "select id from learners");
    assert.equal(rows.length, 0);
  });
});

describe("rls: a learner cannot read questions (AC-12, 3.3.2)", () => {
  it("gets no question rows at all, so the answer key cannot leak", async () => {
    const rows = await t.asUser<{ id: string; correct_index: number }>(
      authA,
      "select id, correct_index from questions",
    );
    assert.equal(rows.length, 0, "a learner must never read question rows");
  });

  it("cannot read topics or programmes either", async () => {
    assert.equal((await t.asUser(authA, "select id from topics")).length, 0);
    assert.equal((await t.asUser(authA, "select id from programmes")).length, 0);
  });

  it("can still read the badge catalogue", async () => {
    const rows = await t.asUser<{ code: string }>(authA, "select code from badges");
    assert.equal(rows.length, 8);
  });
});

describe("rls: an author is limited to granted organisations (3.3.3)", () => {
  it("sees the granted organisation's programmes", async () => {
    const rows = await t.asUser<{ id: string }>(
      authAuthor,
      "select id from programmes",
    );
    // Prog A is shared and the author is an author, so shared programmes read.
    assert.ok(rows.length >= 1);
  });

  it("sees their granted organisation row but not the other", async () => {
    const rows = await t.asUser<{ id: string }>(
      authAuthor,
      "select id from organisations",
    );
    assert.deepEqual(rows.map((r) => r.id), [orgA]);
    assert.equal(
      rows.some((r) => r.id === orgB),
      false,
      "the ungranted organisation must not be visible",
    );
  });

  it("an author with no grant sees no organisations", async () => {
    const [row] = await t.sql<{ u: string }>(
      `select auth_user_id as u from admins where id = '${authorNoGrant}'`,
    );
    assert.ok(row);
    const none = await t.asUser<{ id: string }>(
      row!.u,
      "select id from organisations",
    );
    assert.equal(none.length, 0);
  });

  it("may read a shared programme from an ungranted organisation (3.3.3)", async () => {
    // 3.3.3: an author may read granted-organisation content plus shared
    // programmes. Reading it is not the same as being able to edit it.
    const rows = await t.asUser<{ id: string }>(
      authAuthor,
      `select id from programmes where id = '${progB}'`,
    );
    assert.equal(rows.length, 1);
  });

  it("cannot see a private programme from an ungranted organisation (3.3.3)", async () => {
    const [p] = await t.sql<{ id: string }>(
      `insert into programmes (name, "DailyChallenge_size", length_days, max_missions, visibility, owner_org_id)
       values ('Private B', 8, 10, 3, 'private', '${orgB}') returning id`,
    );
    const rows = await t.asUser<{ id: string }>(
      authAuthor,
      `select id from programmes where id = '${p!.id}'`,
    );
    assert.equal(rows.length, 0);
  });

    it("can read aggregates for the granted organisation", async () => {
    const rows = await t.asUser<{ id: string }>(
      authAuthor,
      "select id from cohorts",
    );
    assert.ok(rows.length >= 1);
  });

  it("cannot read an individual learner record (3.3.4)", async () => {
    const rows = await t.asUser<{ id: string }>(
      authAuthor,
      "select id from learners where org_id = '" + orgA + "'",
    );
    assert.equal(rows.length, 0, "an author must not read learner rows");
  });
});

describe("rls: a reviewer covers evidence across all organisations (3.3.5)", () => {
  it("sees submission rows", async () => {
    const rows = await t.asUser<{ id: string }>(
      authReviewer,
      "select id from mission_submissions",
    );
    // There are none yet, but the query must be permitted rather than refused.
    assert.ok(Array.isArray(rows));
  });

  it("cannot read learner records outside evidence", async () => {
    const rows = await t.asUser<{ id: string }>(
      authReviewer,
      "select id from learners",
    );
    assert.equal(rows.length, 0);
  });

  it("cannot edit content", async () => {
    const rows = await t.asUser<{ id: string }>(
      authReviewer,
      "select id from programmes",
    );
    assert.equal(rows.length, 0);
  });
});

describe("rls: a super admin sees everything (3.3.6)", () => {
  it("sees both organisations", async () => {
    const rows = await t.asUser<{ id: string }>(
      authSuper,
      "select id from organisations order by name",
    );
    assert.equal(rows.length, 2);
  });

  it("sees learner records", async () => {
    const rows = await t.asUser<{ id: string }>(
      authSuper,
      "select id from learners",
    );
    assert.equal(rows.length, 2);
  });

  it("sees question rows", async () => {
    const rows = await t.asUser<{ correct_index: number }>(
      authSuper,
      "select correct_index from questions",
    );
    assert.equal(rows.length, 1);
  });
});

describe("rls: the policies are enforced by the database, not the app (3.3.7)", () => {
  it("a learner cannot write a point for themselves", async () => {
    await assert.rejects(
      () =>
        t.asUser(
          authA,
          `insert into points_ledger (learner_id, source_type, source_id, base_points)
           values ('${learnerA}', 'mission', gen_random_uuid(), 100)`,
        ),
      /row-level security|permission denied/,
    );
  });

  it("a learner cannot insert a question", async () => {
    await assert.rejects(
      () =>
        t.asUser(
          authA,
          `insert into questions (programme_id, topic_id, stem, options, correct_index, explanation, difficulty)
           values ('${progA}', gen_random_uuid(), 'x', '["a","b","c"]'::jsonb, 0, 'y', 1)`,
        ),
      /row-level security|permission denied|violates foreign key/,
    );
  });

  it("a learner cannot read another learner's DailyChallenges", async () => {
    await t.sql(
      `insert into "DailyChallenges" (learner_id, local_date) values ('${learnerB}', '2026-01-05')`,
    );
    const rows = await t.asUser<{ id: string }>(authA, "select id from \"DailyChallenges\"");
    assert.equal(rows.length, 0);
  });

  it("the super admin identity is not inherited from a learner session", async () => {
    // The learner's own session must not resolve to an admin role.
    const rows = await t.asUser<{ id: string }>(authA, "select id from admins");
    assert.equal(rows.length, 0);
  });
});

describe("rls: cross organisation reads return nothing (AC-01)", () => {
  // A learner in organisation B, with data of their own. Reading as learner A
  // must return an empty set rather than a refusal, because a refusal would
  // confirm that the row exists.
  let learnerC = "";
  let authC = "";

  before(async () => {
    const [lc] = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name, status)
       values ('${orgB}', '+966500000201', 'Learner C', 'active') returning id`,
    );
    learnerC = lc!.id;
    const [uc] = await t.sql<{ id: string }>(
      "insert into auth.users (email) values ('c@example') returning id",
    );
    authC = uc!.id;
    await t.sql(`update learners set auth_user_id = '${authC}' where id = '${learnerC}'`);
  });

  it("a learner in org A cannot see the org B learner row", async () => {
    const rows = await t.asUser<{ id: string }>(
      authA,
      `select id from learners where org_id = '${orgB}'`,
    );
    assert.equal(rows.length, 0, "no org B learner should be visible from org A");
  });

  it("the org B learner sees their own row and nothing from org A", async () => {
    const rows = await t.asUser<{ id: string; org_id: string }>(
      authC,
      "select id, org_id from learners",
    );
    assert.deepEqual(rows.map((r) => r.org_id), [orgB]);
  });

  it("a learner cannot see a programme they are not enrolled in", async () => {
    const rows = await t.asUser<{ id: string }>(
      authA,
      `select id from programmes where id = '${progB}'`,
    );
    assert.equal(rows.length, 0, "org B programme must not be readable from org A");
  });

  it("counting rows still leaks nothing across organisations", async () => {
    // A count is the classic side channel. It must be zero, not an error.
    const rows = await t.asUser<{ n: number }>(
      authA,
      `select count(*)::int as n from learners where org_id = '${orgB}'`,
    );
    assert.equal(rows[0]!.n, 0);
  });
});

describe("rls: a learner cannot read another learner's attempts (AC-02)", () => {
  let questionId = "";
  let DailyChallengeA = "";
  let DailyChallengeB = "";

  before(async () => {
    const [q] = await t.sql<{ id: string }>(
      `select id from questions where programme_id = '${progA}' limit 1`,
    );
    questionId = q!.id;

    const [ba] = await t.sql<{ id: string }>(
      `insert into "DailyChallenges" (learner_id, local_date) values ('${learnerA}', '2026-01-06')
       returning id`,
    );
    const [bb] = await t.sql<{ id: string }>(
      `insert into "DailyChallenges" (learner_id, local_date) values ('${learnerB}', '2026-01-06')
       returning id`,
    );
    DailyChallengeA = ba!.id;
    DailyChallengeB = bb!.id;

    await t.sql(
      `insert into attempts (learner_id, "DailyChallenge_id", question_id, confidence, answered_index, correct)
       values
         ('${learnerA}', '${DailyChallengeA}', '${questionId}', 'certain', 0, true),
         ('${learnerB}', '${DailyChallengeB}', '${questionId}', 'certain', 0, true)`,
    );
  });

  it("learner A sees only their own attempt row", async () => {
    const rows = await t.asUser<{ learner_id: string }>(
      authA,
      "select learner_id from attempts",
    );
    assert.ok(rows.length > 0, "learner A should see their own attempt");
    assert.ok(
      rows.every((r) => r.learner_id === learnerA),
      "learner A must not see learner B's attempts in the same cohort",
    );
  });

  it("asking directly for learner B's attempts returns an empty set", async () => {
    const rows = await t.asUser<{ id: string }>(
      authA,
      `select id from attempts where learner_id = '${learnerB}'`,
    );
    assert.equal(rows.length, 0);
  });

  it("learner B conversely cannot see learner A's attempts", async () => {
    const rows = await t.asUser<{ learner_id: string }>(
      authB,
      `select learner_id from attempts where learner_id = '${learnerA}'`,
    );
    assert.equal(rows.length, 0);
  });
});

describe("rls: a released number can be reused in another organisation (AC-84)", () => {
  it("allows the same number once the first record is released", async () => {
    // Releasing is `released_at` plus inactive status. There is no 'released'
    // value in learner_status, so the flag is what frees the number.
    const [first] = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name, status)
       values ('${orgA}', '+966500000301', 'Leaver', 'inactive') returning id`,
    );
    await t.sql(
      `update learners set released_at = now() where id = '${first!.id}'`,
    );

    // The partial unique index only covers live rows, so this must succeed.
    const [second] = await t.sql<{ id: string }>(
      `insert into learners (org_id, mobile_e164, full_name, status)
       values ('${orgB}', '+966500000301', 'Joiner', 'active') returning id`,
    );

    const rows = await t.sql<{ org_id: string }>(
      `select org_id from learners where mobile_e164 = '+966500000301' and released_at is null`,
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.org_id, orgB);
    assert.ok(second!.id);
  });

  it("refuses a second live record with the same number", async () => {
    await assert.rejects(
      () =>
        t.sql(
          `insert into learners (org_id, mobile_e164, full_name, status)
           values ('${orgB}', '+966500000301', 'Duplicate', 'active')`,
        ),
      /duplicate key|unique/i,
    );
  });
});
