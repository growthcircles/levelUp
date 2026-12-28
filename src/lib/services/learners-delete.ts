/**
 * Deleting a learner, 4.5.1 to 4.5.5, AC-44 and AC-133.
 *
 * The deletion itself is a database function, so the atomic part lives where it
 * can be atomic. This file does the two things a database cannot:
 *
 *   1. remove the evidence files from storage first, because a database
 *      function cannot roll back an object store delete
 *   2. record what was removed, so the operator can see it happened
 *
 * The order is chosen for the failure case: if the storage purge fails, nothing is
 * deleted and the operator is told, rather than leaving a deleted record whose
 * photos are still readable by a signed URL.
 */

import "server-only";

import { createServiceClient } from "../supabase/service.ts";
import { EVIDENCE_BUCKET } from "../evidence/policy.ts";

export type DeleteFailure =
  | "learner_not_found"
  | "storage_purge_failed"
  | "delete_failed";

export interface DeleteOutcome {
  deleted: boolean;
  /** Evidence objects removed. */
  artefactsRemoved: number;
  /** The audit entity reference that survives the deletion. */
  entityRef: string | null;
  failure?: DeleteFailure;
  message?: string;
}

/** Every object under a learner's prefix, walking folders as needed. */
async function listLearnerObjects(learnerId: string): Promise<string[]> {
  const db = createServiceClient();
  const found: string[] = [];

  async function walk(prefix: string): Promise<void> {
    const { data, error } = await db.storage
      .from(EVIDENCE_BUCKET)
      .list(prefix, { limit: 1000 });
    if (error || !data) return;

    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      // A folder comes back with a null id.
      if (entry.id === null) {
        await walk(path);
      } else {
        found.push(path);
      }
    }
  }

  await walk(`learners/${learnerId}`);
  return found;
}

/**
 * Delete a learner and everything that identifies them.
 *
 * Evidence first, database second. A learner with no photos still gets a correct
 * delete; a storage outage refuses the whole operation rather than half doing it.
 */
export async function deleteLearner(args: {
  learnerId: string;
  actorId: string;
  actorRole: string;
}): Promise<DeleteOutcome> {
  const db = createServiceClient();

  const { data: learner } = await db
    .from("learners")
    .select("id")
    .eq("id", args.learnerId)
    .maybeSingle();

  if (!learner) {
    return {
      deleted: false,
      artefactsRemoved: 0,
      entityRef: null,
      failure: "learner_not_found",
      message: "That learner no longer exists.",
    };
  }

  // 4.5.2, evidence artefacts purged before the row goes.
  let removed = 0;
  try {
    const objects = await listLearnerObjects(args.learnerId);
    if (objects.length > 0) {
      const { error } = await db.storage.from(EVIDENCE_BUCKET).remove(objects);
      if (error) {
        return {
          deleted: false,
          artefactsRemoved: 0,
          entityRef: args.learnerId,
          failure: "storage_purge_failed",
          message:
            "The evidence photos could not be removed, so the learner was not deleted. Try again.",
        };
      }
      removed = objects.length;
    }
  } catch {
    return {
      deleted: false,
      artefactsRemoved: 0,
      entityRef: args.learnerId,
      failure: "storage_purge_failed",
      message:
        "The evidence photos could not be removed, so the learner was not deleted. Try again.",
    };
  }

  // 4.5.1 and 4.5.3: the row and its history go, the audit trail stays.
  const { error } = await db.rpc("delete_learner", {
    p_learner_id: args.learnerId,
    p_actor_id: args.actorId,
    p_actor_role: args.actorRole,
  });

  if (error) {
    return {
      deleted: false,
      artefactsRemoved: removed,
      entityRef: args.learnerId,
      failure: "delete_failed",
      message: "The learner could not be deleted. Try again.",
    };
  }

  return {
    deleted: true,
    artefactsRemoved: removed,
    entityRef: args.learnerId,
  };
}
