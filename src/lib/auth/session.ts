import "server-only";

import { localDateIn, weekStartIn } from "../domain/orgtime.ts";
import { maskMobile } from "../domain/mobile.ts";
import { createClient } from "../supabase/server.ts";
import { createServiceClient } from "../supabase/service.ts";

export interface CurrentLearner {
  learnerId: string;
  orgId: string;
  timezone: string;
  weekStart: number;
  fullName: string;
  /** Masked form of the sign-in number, per AC-46. Never the full number. */
  maskedMobile: string;
  /**
   * True once the learner has finished the orientation screen (5.1.4).
   * Null in the database means it has not been shown, so Home sends them there.
   */
  orientationSeen: boolean;
}

/**
 * Resolve the signed-in learner from the session cookie.
 *
 * Supabase Auth is authoritative for identity (see BUILD-STATUS.md), so
 * `learners.id` is the auth user id. Returns null when there is no session, or
 * when the authenticated user is not an active learner, which the routes turn
 * into a 401.
 */
export async function currentLearner(): Promise<CurrentLearner | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const service = createServiceClient();
  const { data } = await service
    .from("learners")
    .select(
      "id, org_id, full_name, mobile_e164, released_at, status, orientation_seen_at, organisation:organisations(timezone, week_start)",
    )
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!data) return null;
  if (data.released_at) return null;
  if (data.status === "inactive") return null;

  const org = data.organisation as unknown as
    | { timezone: string; week_start: number }
    | null;

  return {
    learnerId: data.id as string,
    orgId: data.org_id as string,
    timezone: org?.timezone ?? "Europe/London",
    weekStart: org?.week_start ?? 1,
    fullName: (data.full_name as string) ?? "",
    maskedMobile: maskMobile((data.mobile_e164 as string) ?? ""),
    // Boolean, not `!== null`. A column that the REST schema cache has not
    // picked up yet reads as undefined, and `undefined !== null` is true, which
    // silently marked every learner as already oriented. Absent or null both
    // mean "not seen", which sends them to the orientation screen.
    orientationSeen: Boolean(data.orientation_seen_at),
  };
}

/** Re-exported so routes import one module for both session and dates. */
export { localDateIn, weekStartIn };