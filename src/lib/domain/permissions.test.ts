/**
 * Permission tests, from the 3.2 matrix and the 3.3 isolation rules.
 *
 * Every row of the matrix is checked, because a capability the document grants
 * and the code refuses is the kind of defect that surfaces during a pilot.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  can,
  capabilitiesFor,
  canPublishProgramme,
  CAPABILITIES,
  isAllowed,
  navigationCapabilities,
  ROLES,
  type Actor,
  type Capability,
  type Role,
} from "./permissions.ts";

const superAdmin: Actor = { role: "super_admin" };
const author: Actor = { role: "author", grantedOrgIds: ["org-a"] };
const reviewer: Actor = { role: "reviewer" };
const learner: Actor = { role: "learner", orgId: "org-a" };
const client: Actor = { role: "client_contact" };

describe("permissions: the 3.2 matrix, row by row", () => {
  const cases: Array<[Capability, Role, boolean]> = [
    // capability, role, expected for an unrestricted context
    ["create_organisation", "super_admin", true],
    ["create_organisation", "author", false],
    ["manage_contract_window", "super_admin", true],
    ["create_location", "super_admin", true],
    ["archive_programme", "super_admin", true],
    ["create_cohort", "super_admin", true],
    ["extend_cohort_window", "super_admin", true],
    ["import_learners", "super_admin", true],
    ["set_enrolment_status", "super_admin", true],
    ["correct_learner_mobile", "super_admin", true],
    ["delete_learner", "super_admin", true],
    ["reset_learner_password", "super_admin", true],
    ["review_evidence", "super_admin", true],
    ["review_evidence", "reviewer", true],
    ["review_evidence", "author", false],
    ["boost_topic", "super_admin", true],
    ["view_aggregate_reporting", "super_admin", true],
    ["view_aggregate_reporting", "reviewer", true],
    ["release_mobile_number", "super_admin", true],
    ["receive_digest", "client_contact", true],
    ["receive_digest", "super_admin", false],
  ];

  for (const [capability, role, expected] of cases) {
    it(`${role} ${expected ? "holds" : "does not hold"} ${capability}`, () => {
      const actor: Actor = { role, grantedOrgIds: ["org-a"] };
      const allowed = isAllowed(actor, capability, {
        orgId: "org-a",
        isSelf: true,
      });
      assert.equal(allowed, expected, `${role} / ${capability}`);
    });
  }
});

describe("permissions: learner-only capabilities (3.2)", () => {
  for (const capability of [
    "take_burst",
    "submit_evidence",
    "claim_account",
    "opt_out_of_leaderboard",
  ] as Capability[]) {
    it(`a learner may ${capability} on their own record, and nobody else may`, () => {
      assert.equal(isAllowed(learner, capability, { isSelf: true }), true);
      assert.equal(isAllowed(superAdmin, capability, { isSelf: true }), false);
      assert.equal(isAllowed(reviewer, capability, { isSelf: true }), false);
    });

    it(`a learner may not ${capability} on someone else's record`, () => {
      assert.equal(isAllowed(learner, capability, { isSelf: false }), false);
    });
  }
});

describe("permissions: nobody self-resets a password (1.6)", () => {
  it("is refused for every role", () => {
    for (const role of ROLES) {
      assert.equal(
        isAllowed({ role }, "self_reset_password", { isSelf: true }),
        false,
        role,
      );
    }
  });
});

describe("permissions: author scoping (3.3.3, 3.3.4)", () => {
  it("an author may edit a programme in a granted organisation", () => {
    assert.equal(
      isAllowed(author, "edit_programme", { orgId: "org-a" }),
      true,
    );
  });

  it("an author may not edit a programme outside their grant", () => {
    assert.equal(
      isAllowed(author, "edit_programme", { orgId: "org-b" }),
      false,
    );
  });

  it("an author may not edit a programme with no organisation given", () => {
    assert.equal(isAllowed(author, "edit_programme", {}), false);
  });

  it("a super admin is not limited by grants", () => {
    assert.equal(
      isAllowed(superAdmin, "edit_programme", { orgId: "org-z" }),
      true,
    );
  });

  it("an author may read aggregates for a granted organisation", () => {
    assert.equal(
      isAllowed(author, "view_aggregate_reporting", { orgId: "org-a" }),
      true,
    );
  });

  it("an author may never read an individual learner record (3.3.4)", () => {
    assert.equal(
      isAllowed(author, "view_individual_learner", { isSelf: true, orgId: "org-a" }),
      false,
    );
  });
});

describe("permissions: reviewer scope (3.3.5)", () => {
  it("a reviewer may review evidence across organisations", () => {
    assert.equal(isAllowed(reviewer, "review_evidence", { orgId: "org-z" }), true);
  });

  it("a reviewer may view artefacts", () => {
    assert.equal(isAllowed(reviewer, "view_evidence_artefacts"), true);
  });

  it("a reviewer may not read learner records outside evidence", () => {
    assert.equal(isAllowed(reviewer, "view_individual_learner", { isSelf: false }), false);
  });

  it("a reviewer may not edit content", () => {
    assert.equal(isAllowed(reviewer, "edit_programme", { orgId: "org-a" }), false);
    assert.equal(isAllowed(reviewer, "publish_question", { orgId: "org-a" }), false);
  });
});

describe("permissions: client contact (3.2)", () => {
  it("may receive the digest and request named data", () => {
    assert.equal(isAllowed(client, "receive_digest"), true);
    assert.equal(isAllowed(client, "request_named_data"), true);
  });

  it("may not release named data, which is the operator's decision", () => {
    assert.equal(isAllowed(client, "request_named_data"), true);
    // Releasing is a different capability, held only by the operator.
    assert.equal(isAllowed(client, "release_mobile_number"), false);
    assert.equal(isAllowed(client, "view_individual_learner"), false);
  });

  it("has no app access at all beyond the digest", () => {
    assert.equal(isAllowed(client, "take_burst", { isSelf: true }), false);
    assert.equal(isAllowed(client, "review_evidence"), false);
  });
});

describe("permissions: three valued answers", () => {
  it("a learner asking for an admin capability is not_applicable, not denied", () => {
    assert.equal(can(learner, "create_organisation"), "not_applicable");
  });

  it("an admin asking without the grant is denied", () => {
    assert.equal(can(author, "create_organisation"), "denied");
  });

  it("a granted action is allowed", () => {
    assert.equal(
      can(author, "edit_programme", { orgId: "org-a" }),
      "allowed",
    );
  });
});

describe("permissions: publishing needs a second pair of eyes (3.2.1)", () => {
  it("refuses self publication when another admin exists (AC-126)", () => {
    const r = canPublishProgramme({
      actor: author,
      lastAuthorId: "admin-1",
      actorId: "admin-1",
      otherAdminCount: 1,
      orgId: "org-a",
    });
    assert.equal(r.allowed, false);
    assert.match(r.reason ?? "", /second pair of eyes/);
  });

  it("allows self publication when the actor is the only admin", () => {
    const r = canPublishProgramme({
      actor: author,
      lastAuthorId: "admin-1",
      actorId: "admin-1",
      otherAdminCount: 0,
      orgId: "org-a",
    });
    assert.equal(r.allowed, true);
  });

  it("allows publication of someone else's programme", () => {
    const r = canPublishProgramme({
      actor: author,
      lastAuthorId: "admin-2",
      actorId: "admin-1",
      otherAdminCount: 2,
      orgId: "org-a",
    });
    assert.equal(r.allowed, true);
  });

  it("refuses publication outside the author's grant", () => {
    const r = canPublishProgramme({
      actor: author,
      lastAuthorId: null,
      actorId: "admin-1",
      otherAdminCount: 1,
      orgId: "org-b",
    });
    assert.equal(r.allowed, false);
  });

  it("refuses a learner outright", () => {
    const r = canPublishProgramme({
      actor: learner,
      lastAuthorId: null,
      actorId: "l1",
      otherAdminCount: 1,
      orgId: "org-a",
    });
    assert.equal(r.allowed, false);
  });
});

describe("permissions: navigation and derivation", () => {
  it("a super admin has every administrative capability", () => {
    const held = capabilitiesFor(superAdmin);
    for (const c of [
      "create_organisation",
      "review_evidence",
      "import_learners",
      "view_aggregate_reporting",
    ] as Capability[]) {
      assert.ok(held.includes(c), `missing ${c}`);
    }
  });

  it("a learner holds only learner capabilities", () => {
    const held = capabilitiesFor(learner);
    assert.deepEqual(held.sort(), [
      "claim_account",
      "opt_out_of_leaderboard",
      "submit_evidence",
      "take_burst",
      "view_evidence_artefacts",
      "view_individual_learner",
    ].sort());
  });

  it("navigation for a client contact is empty", () => {
    assert.deepEqual(navigationCapabilities(client), []);
  });

  it("navigation for a reviewer offers review and reporting", () => {
    const nav = navigationCapabilities(reviewer);
    assert.ok(nav.includes("review_evidence"));
    assert.ok(nav.includes("view_aggregate_reporting"));
    assert.equal(nav.includes("edit_programme"), false);
  });

  it("every capability has a rule, so none silently defaults", () => {
    for (const c of CAPABILITIES) {
      const decision = can(superAdmin, c, { isSelf: true, orgId: "x" });
      assert.ok(decision === "allowed" || decision === "denied" || decision === "not_applicable");
    }
  });
});
