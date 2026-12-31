import "server-only";

import { isDemoInstance } from "../config/instance.ts";
import { createServiceClient } from "../supabase/service.ts";

/**
 * Demo instance only: lift the once-per-day gate on purpose.
 *
 * Clears the learner's COMPLETED DailyChallenge for one local date so the same
 * day can be served and played again — a presenter can run the flow as many
 * times as the room asks. An open challenge (with answers in progress) is left
 * alone, so a refresh mid-session still resumes. The challenge's items and
 * attempts go first, because they key off the challenge id. Earlier history is
 * kept so the course stays marked "started" and the welcome / video /
 * pre-course flow is not re-triggered.
 *
 * Call it BEFORE serveBurst, not after: within one server render, Next's fetch
 * memoization would hand a second serveBurst the same stale "completed" row.
 *
 * A no-op in production: there the once-per-day gate is enforced and the
 * service reports `already_completed` instead.
 */
export async function clearTodaysChallengeForDemo(
  learnerId: string,
  today: Date,
  programmeId?: string,
): Promise<boolean> {
  if (!isDemoInstance()) return false;

  const service = createServiceClient();
  const day = today.toISOString().slice(0, 10);

  const { data: rows } = await service
    .from("DailyChallenges")
    .select("id, programme_id")
    .eq("learner_id", learnerId)
    .eq("local_date", day)
    .eq("status", "completed");

  const targets = (rows ?? []).filter(
    (r) => !programmeId || (r.programme_id as string) === programmeId,
  );
  if (targets.length === 0) return false;

  const ids = targets.map((r) => r.id as string);
  for (const id of ids) {
    await service.from("DailyChallenge_items").delete().eq("DailyChallenge_id", id);
    await service.from("attempts").delete().eq("DailyChallenge_id", id);
  }
  await service.from("DailyChallenges").delete().in("id", ids);
  return true;
}
