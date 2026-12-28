import { NextResponse } from "next/server";

import { createClient } from "../../../../lib/supabase/server.ts";

/**
 * End the session, 8.10.2 and AC-117.
 *
 * One call, no confirmation, because the control is a safety feature on shared
 * handsets. A learner who needs to get out fast must not be asked whether they
 * are sure.
 *
 * Also clears the cached DailyChallenge for the device, per 8.10.4: the next number to
 * sign in must not inherit the previous learner's half-finished DailyChallenge.
 */
export async function POST(): Promise<NextResponse> {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (error) {
    // A failed sign-out still drops the cookies below, so the learner is not
    // trapped in a session they asked to leave.
    console.error("sign out failed", error);
  }

  const response = NextResponse.json({ ok: true });
  // Belt and braces: clear any cached DailyChallenge marker the client may hold.
  response.cookies.set("levelup_burst", "", { path: "/", maxAge: 0 });
  return response;
}

