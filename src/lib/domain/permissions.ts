/**
 * Roles and capabilities, 03-design-document.md 3.2 and 3.3.
 *
 * This module is the single statement of who may do what. Routes call it, and
 * the database policies in 0002_rls.sql enforce the same rules again at the row
 * level, because 3.3.7 says isolation cannot rest on application code alone.
 *
 * A capability answer is deliberately three valued: allowed, denied, or
 * not_applicable. That third value matters because "a learner cannot create an
 * organisation" and "an author cannot delete a learner" are both true, but only
 * the second should render a refusal to a signed-in person.
 */

export type Role = "super_admin" | "author" | "reviewer" | "learner" | "client_contact";

export const ROLES: readonly Role[] = [
  "super_admin",
  "author",
  "reviewer",
  "learner",
  "client_contact",
] as const;

export type Capability =
  | "create_organisation"
  | "manage_contract_window"
  | "create_location"
  | "edit_programme"
  | "publish_question"
  | "archive_programme"
  | "create_cohort"
  | "extend_cohort_window"
  | "import_learners"
  | "set_enrolment_status"
  | "correct_learner_mobile"
  | "delete_learner"
  | "reset_learner_password"
  | "review_evidence"
  | "view_evidence_artefacts"
  | "boost_topic"
  | "view_aggregate_reporting"
  | "view_individual_learner"
  | "receive_digest"
  | "request_named_data"
  | "release_mobile_number"
  | "take_burst"
  | "submit_evidence"
  | "claim_account"
  | "self_reset_password"
  | "opt_out_of_leaderboard";

export const CAPABILITIES: readonly Capability[] = [
  "create_organisation",
  "manage_contract_window",
  "create_location",
  "edit_programme",
  "publish_question",
  "archive_programme",
  "create_cohort",
  "extend_cohort_window",
  "import_learners",
  "set_enrolment_status",
  "correct_learner_mobile",
  "delete_learner",
  "reset_learner_password",
  "review_evidence",
  "view_evidence_artefacts",
  "boost_topic",
  "view_aggregate_reporting",
  "view_individual_learner",
  "receive_digest",
  "request_named_data",
  "release_mobile_number",
  "take_burst",
  "submit_evidence",
  "claim_account",
  "self_reset_password",
  "opt_out_of_leaderboard",
] as const;

export interface Actor {
  role: Role;
  /** Organisations this admin has been granted. Ignored for super admins. */
  grantedOrgIds?: string[];
  /** Present for learners: their own organisation. */
  orgId?: string;
}

export type Decision = "allowed" | "denied" | "not_applicable";

interface CapabilityRule {
  /** Roles that hold the capability at all. */
  roles: Role[];
  /**
   * Roles subject to the organisation grant. Roles in `roles` but not here
   * bypass it, which is how a super admin sees everything (3.3.6) and a
   * reviewer sees every organisation's evidence (3.3.5).
   */
  scopedRoles?: Role[];
  /**
   * Roles that must be acting on their own record. A reviewer viewing evidence
   * artefacts is not acting on their own record, so the restriction is listed
   * per role rather than per capability.
   */
  selfRoles?: Role[];
}

/**
 * The matrix from 3.2, written once. "Request only" entries appear as
 * `request_named_data` for the client contact and as a refusal for the learner
 * correcting their own number, because the learner asks a person, not the app.
 */
const RULES: Record<Capability, CapabilityRule> = {
  create_organisation: { roles: ["super_admin"] },
  manage_contract_window: { roles: ["super_admin"] },
  create_location: { roles: ["super_admin"] },
  // 3.3.3: an author may edit content only for organisations granted to them.
  edit_programme: { roles: ["super_admin", "author"], scopedRoles: ["author"] },
  publish_question: { roles: ["super_admin", "author"], scopedRoles: ["author"] },
  archive_programme: { roles: ["super_admin"] },
  create_cohort: { roles: ["super_admin"] },
  extend_cohort_window: { roles: ["super_admin"] },
  import_learners: { roles: ["super_admin"] },
  set_enrolment_status: { roles: ["super_admin"] },
  // 3.2: a learner cannot correct their own number. It is an admin action.
  correct_learner_mobile: { roles: ["super_admin"] },
  delete_learner: { roles: ["super_admin"] },
  reset_learner_password: { roles: ["super_admin"] },
  // 3.3.5: a reviewer covers evidence and aggregate reporting across all orgs.
  review_evidence: { roles: ["super_admin", "reviewer"] },
  view_evidence_artefacts: {
    roles: ["super_admin", "reviewer", "learner"],
    selfRoles: ["learner"],
  },
  // 3.3.4: an author may read aggregates for granted organisations, never a
  // learner record.
  boost_topic: { roles: ["super_admin", "author"], scopedRoles: ["author"] },
  view_aggregate_reporting: {
    roles: ["super_admin", "author", "reviewer"],
    selfRoles: [],
    scopedRoles: ["author"],
  },
  view_individual_learner: { roles: ["super_admin", "learner"], selfRoles: ["learner"] },
  receive_digest: { roles: ["client_contact"] },
  request_named_data: { roles: ["client_contact", "super_admin"] },
  release_mobile_number: { roles: ["super_admin"] },
  take_burst: { roles: ["learner"], selfRoles: ["learner"] },
  submit_evidence: { roles: ["learner"], selfRoles: ["learner"] },
  claim_account: { roles: ["learner"], selfRoles: ["learner"] },
  // 1.6: no self-service reset for anyone. Recovery is an admin action.
  self_reset_password: { roles: [] },
  opt_out_of_leaderboard: { roles: ["learner"], selfRoles: ["learner"] },
};

export interface CapabilityContext {
  /** The organisation the action concerns, when that matters. */
  orgId?: string;
  /** True when the actor is acting on their own record. */
  isSelf?: boolean;
}

/**
 * Answer whether the actor holds a capability.
 *
 * Super admins hold every administrative capability (3.3.6) but still do not
 * hold learner-only ones: a super admin cannot take a DailyChallenge in a learner's
 * place, and modelling it otherwise would let a demo pass as real use.
 */
export function can(
  actor: Actor,
  capability: Capability,
  context: CapabilityContext = {},
): Decision {
  const rule = RULES[capability];
  if (!rule) return "denied";

  if (!rule.roles.includes(actor.role)) {
    // A learner asking for an admin capability is not a mistake to explain.
    return actor.role === "learner" ? "not_applicable" : "denied";
  }

  if (rule.selfRoles?.includes(actor.role) && !context.isSelf) return "denied";

  if (rule.scopedRoles?.includes(actor.role)) {
    const target = context.orgId;
    if (!target) return "denied";
    const granted = actor.grantedOrgIds ?? [];
    return granted.includes(target) ? "allowed" : "denied";
  }

  return "allowed";
}

/** Boolean convenience for guards that only need a yes or no. */
export function isAllowed(
  actor: Actor,
  capability: Capability,
  context: CapabilityContext = {},
): boolean {
  return can(actor, capability, context) === "allowed";
}

/** Every capability an actor holds, for building admin navigation. */
export function capabilitiesFor(actor: Actor): Capability[] {
  // Assume the actor is acting on their own record and within their own
  // organisation, which is what a navigation bar needs to decide what to show.
  return CAPABILITIES.filter(
    (c) => can(actor, c, { isSelf: true, orgId: actor.orgId ?? actor.grantedOrgIds?.[0] }) === "allowed",
  );
}

/**
 * 3.2.1: where a second admin exists, a programme cannot be published by the
 * person who authored it. The matrix grants publish; the workflow constrains it.
 */
export function canPublishProgramme(args: {
  actor: Actor;
  /** The admin who last edited the programme, if known. */
  lastAuthorId: string | null;
  actorId: string;
  /** Active admins other than the actor. */
  otherAdminCount: number;
  orgId?: string;
}): { allowed: boolean; reason?: string } {
  if (!isAllowed(args.actor, "publish_question", { orgId: args.orgId })) {
    return { allowed: false, reason: "You cannot publish questions." };
  }
  const isSelfAuthored =
    args.lastAuthorId !== null && args.lastAuthorId === args.actorId;
  if (isSelfAuthored && args.otherAdminCount > 0) {
    return {
      allowed: false,
      reason:
        "Programmes are published by someone other than their author, so a second pair of eyes is on the content. Ask another admin to publish this.",
    };
  }
  return { allowed: true };
}

/**
 * Which capabilities a role must never be offered in a navigation bar, so an
 * interface does not show a control that always refuses.
 */
export function navigationCapabilities(actor: Actor): Capability[] {
  const order: Capability[] = [
    "view_aggregate_reporting",
    "edit_programme",
    "publish_question",
    "review_evidence",
    "create_cohort",
    "import_learners",
    "boost_topic",
    "create_organisation",
    "release_mobile_number",
  ];
  return order.filter(
    (c) => can(actor, c, { isSelf: true, orgId: actor.orgId ?? actor.grantedOrgIds?.[0] }) === "allowed",
  );
}
