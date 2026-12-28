import { NextResponse } from "next/server";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";

/**
 * Record that the learner has finished the orientation screen (5.1.4).
 *
 * Idempotent: a double tap keeps the first timestamp rather than moving it. The
 * write is service role because the learner's own row is not writable to them,
 * which is the same boundary every other learner update uses.
 */
export async function POST(): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const service = createServiceClient();
  const { error } = await service
    .from("learners")
    .update({ orientation_seen_at: new Date().toISOString() })
    .eq("id", learner.learnerId)
    .is("orientation_seen_at", null);

  if (error) {
    console.error("orientation seen failed", error);
    return NextResponse.json(
      { error: "Could not save that. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}