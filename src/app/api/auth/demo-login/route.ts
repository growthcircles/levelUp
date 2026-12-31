import { NextResponse } from "next/server";

import { AUTH_FAILURE_MESSAGE } from "../../../../lib/domain/credentials.ts";
import { syntheticEmail } from "../../../../lib/domain/mobile.ts";
import { createClient } from "../../../../lib/supabase/server.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { LIMITS, rateLimit } from "../../../../lib/auth/rate-limit.ts";
import { normaliseForOrg } from "../../../../lib/auth/phones.ts";
import { isDemoInstance } from "../../../../lib/config/instance.ts";

/**
 * One tap entry into the seeded demo learner.
 *
 * The external review's first objection was that a stranger cannot see the
 * product without credentials. This route answers that without weakening anything:
 *
 *   - it is off unless DEMO_LOGIN_ENABLED is "1", so it can be switched off with
 *     one environment change once real users are on
 *   - it signs in one fixed seeded account, never an arbitrary identity
 *   - it has its own rate limit, so reviewers cannot exhaust the real login limit
 *   - it takes no input at all, so there is nothing to inject
 *
 * It is a door to a demo account, not a bypass of authentication: the password is
 * still checked by Supabase.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!isDemoInstance() || process.env.DEMO_LOGIN_ENABLED !== "1") {
    return NextResponse.json({ error: "Demo sign in is not available." }, { status: 404 });
  }

  const mobile = process.env.DEMO_LOGIN_MOBILE ?? "+966501234567";
  const password = process.env.DEMO_LOGIN_PASSWORD ?? "levelup123";

  // A separate bucket, so demo traffic never consumes a real learner's allowance.
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const demoLimit = rateLimit(`demo:${ip}`, 120, LIMITS.loginPerIp.windowMs);
  if (!demoLimit.allowed) {
    return NextResponse.json(
      { error: "Too many demo sign ins from here. Try again shortly." },
      { status: 429 },
    );
  }

  const parsed = normaliseForOrg(mobile, "SA");
  const parsedGb = normaliseForOrg(mobile, "GB");
  const e164 = parsed.ok && parsed.e164 ? parsed.e164 : parsedGb.e164;
  if (!e164) {
    return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 400 });
  }

  const service = createServiceClient();
  const { data: learner } = await service
    .from("learners")
    .select("id, email, mobile_e164, claimed_at, status")
    .eq("mobile_e164", e164)
    .is("released_at", null)
    .maybeSingle();

  if (!learner || !learner.claimed_at || learner.status === "inactive") {
    return NextResponse.json(
      { error: "The demo account is not ready yet." },
      { status: 409 },
    );
  }

  const authEmail = learner.email ?? syntheticEmail(learner.mobile_e164);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: authEmail,
    password,
  });

  if (error || !data.session) {
    // Do not leak which half failed.
    return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}