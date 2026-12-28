import { NextResponse } from "next/server";

import { currentLearner } from "../../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../../lib/supabase/service.ts";
import {
  EVIDENCE_BUCKET,
  SIGNED_URL_SECONDS,
} from "../../../../../lib/evidence/policy.ts";

/**
 * A short lived URL for one evidence photo, 8.3.2 and AC-45.
 *
 * The bucket is private, so there is no durable link to leak. This route mints a
 * signed URL that expires in 300 seconds and returns nothing else.
 *
 * Authorisation is checked here rather than trusted from the client: a learner
 * may read only their own evidence, and the path must sit under their own prefix.
 * An operator with review rights reads through the admin route, not this one.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!path) {
    return NextResponse.json({ error: "No path given" }, { status: 400 });
  }

  // The learner may only sign their own prefix. Without this a signed URL for
  // someone else's photo could be minted by guessing a path.
  const ownPrefix = `learners/${learner.learnerId}/`;
  if (!path.startsWith(ownPrefix)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const service = createServiceClient();
  const { data, error } = await service.storage
    .from(EVIDENCE_BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    url: data.signedUrl,
    expiresIn: SIGNED_URL_SECONDS,
  });
}
