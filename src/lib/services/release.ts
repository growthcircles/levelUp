/**
 * Releasing a mobile number, 6.12 and AC-131.
 *
 * The decision is made by canReleaseNumber, which is pure and tested. This file
 * only gathers the facts and applies the outcome, so the rule cannot drift
 * between the check and the action.
 */

import "server-only";

import {
  canReleaseNumber,
  type ReleaseDecision,
  type ReleaseFacts,
} from "../domain/release.ts";
import { createServiceClient } from "../supabase/service.ts";

export interface ReleaseOutcome {
  released: boolean;
  decision: ReleaseDecision;
}

/** Gather the four preconditions for one learner. */
export async function gatherReleaseFacts(
  learnerId: string,
): Promise<ReleaseFacts> {
  const db = createServiceClient();

  const [learner, enrolments, submissions, threads, ledger, lastAttempt] =
    await Promise.all([
      db
        .from("learners")
        .select("released_at")
        .eq("id", learnerId)
        .maybeSingle(),
      db
        .from("enrolments")
        .select("id", { count: "exact", head: true })
        .eq("learner_id", learnerId)
        .eq("status", "active"),
      db
        .from("mission_submissions")
        .select("id", { count: "exact", head: true })
        .eq("learner_id", learnerId)
        .eq("status", "submitted"),
      db
        .from("coach_threads")
        .select("id, submission_id, mission_submissions!inner(learner_id)", {
          count: "exact",
          head: true,
        })
        .eq("mission_submissions.learner_id", learnerId)
        .is("closed_at", null),
      db
        .from("points_ledger")
        .select("id", { count: "exact", head: true })
        .eq("learner_id", learnerId)
        .eq("provisional", true)
        .is("reversed_at", null),
      db
        .from("attempts")
        .select("created_at")
        .eq("learner_id", learnerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const lastSeen = (lastAttempt.data as { created_at?: string } | null)?.created_at;
  const daysInactive = lastSeen
    ? Math.floor((Date.now() - new Date(lastSeen).getTime()) / 86_400_000)
    : null;

  return {
    activeEnrolments: enrolments.count ?? 0,
    submissionsAwaitingReview: submissions.count ?? 0,
    openCoachThreads: threads.count ?? 0,
    provisionalPoints: ledger.count ?? 0,
    alreadyReleased: Boolean(
      (learner.data as { released_at?: string | null } | null)?.released_at,
    ),
    daysInactive,
  };
}

/**
 * Release a learner's number, or refuse and name why.
 *
 * The history stays attached to the same learner row, so nothing is lost and the
 * old organisation keeps its record. Only the number is freed, by setting
 * released_at, which the partial unique index reads.
 */
export async function releaseNumber(args: {
  learnerId: string;
  actorId: string;
  actorRole: string;
}): Promise<ReleaseOutcome> {
  const facts = await gatherReleaseFacts(args.learnerId);
  const decision = canReleaseNumber(facts);
  if (!decision.allowed) return { released: false, decision };

  const db = createServiceClient();

  const { error } = await db
    .from("learners")
    .update({
      released_at: new Date().toISOString(),
      status: "inactive",
    })
    .eq("id", args.learnerId);

  if (error) {
    console.error("release failed", error.message);
    return {
      released: false,
      decision: {
        allowed: false,
        waivedForInactivity: false,
        blockers: [
          {
            code: "provisional_points",
            message: "The number could not be released. Try again.",
          },
        ],
      },
    };
  }

  // The audit entry names the acting staff id, per 4.2. It deliberately carries
  // no learner name or number: the entity reference is the pseudonymous id.
  await db.from("audit_log").insert({
    actor_id: args.actorId,
    actor_role: args.actorRole,
    action: "release_mobile",
    entity: "learner",
    entity_ref: args.learnerId,
    detail: {
      waived_for_inactivity: decision.waivedForInactivity,
      days_inactive: facts.daysInactive,
    },
  });

  return { released: true, decision };
}