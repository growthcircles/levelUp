import { NextResponse } from "next/server";

import { AUTH_FAILURE_MESSAGE } from "../../../../lib/domain/credentials.ts";
import { parseIdentity } from "../../../../lib/domain/identity.ts";
import { syntheticEmail } from "../../../../lib/domain/mobile.ts";
import { createClient } from "../../../../lib/supabase/server.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { LIMITS, rateLimit } from "../../../../lib/auth/rate-limit.ts";
import { normaliseForOrg } from "../../../../lib/auth/phones.ts";

interface Body {
  identity?: unknown;
  /** Older clients sent `mobile`. Kept so a cached page cannot lock anyone out. */
  mobile?: unknown;
  password?: unknown;
}

function fail(): NextResponse {
  return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 400 });
}

/**
 * Sign in with a mobile number or an email address, plus password. 6.4 and 1.3.
 *
 * One route for both audiences. The identity is detected from the input:
 * anything with an @ is treated as an email, everything else as a number. A
 * frontline learner and an office worker use the same screen.
 *
 * A mobile learner is mapped to a synthetic address on a domain we own, because
 * Supabase Auth needs an email identifier and they have none. No mail is sent
 * there. An email learner uses their real address, which is what makes password
 * reset possible.
 *
 * Every failure returns the same message and status, so the response cannot be
 * used to discover whether an identity is registered or claimed (AC-03).
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail();
  }

  const rawIdentity =
    typeof body.identity === "string"
      ? body.identity
      : typeof body.mobile === "string"
        ? body.mobile
        : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!rawIdentity || !password) return fail();

  const identity = parseIdentity(rawIdentity);
  if (!identity) return fail();

  // Two limits: per identity, and per IP. A per-identity limit alone would still
  // let an attacker spray across many identities (AC-59, AC-76).
  const byIdentity = rateLimit(
    `login:${rawIdentity.trim().toLowerCase()}`,
    LIMITS.loginPerNumber.limit,
    LIMITS.loginPerNumber.windowMs,
  );
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const byIp = rateLimit(
    `login-ip:${ip}`,
    LIMITS.loginPerIp.limit,
    LIMITS.loginPerIp.windowMs,
  );
  if (!byIdentity.allowed || !byIp.allowed) {
    return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 429 });
  }

  const service = createServiceClient();

  // Resolve the record, then confirm it is claimed and active before attempting
  // the credential.
  //
  // The auth identity is decided by the record, not by which field was typed:
  // a learner with a real email uses it, a mobile-only learner uses the synthetic
  // address. That is what lets one person have both a number and an address and
  // sign in with either.
  let authEmail: string | null = null;

  if (identity.kind === "email") {
    const { data: learner } = await service
      .from("learners")
      .select("id, claimed_at, status, email")
      .eq("email", identity.email)
      .is("released_at", null)
      .maybeSingle();

    if (!learner || !learner.claimed_at || learner.status === "inactive") {
      return fail();
    }
    authEmail = learner.email ?? null;
  } else {
    const parsed = normaliseForOrg(identity.raw, "SA");
    const parsedGb = normaliseForOrg(identity.raw, "GB");
    const e164 = parsed.ok && parsed.e164 ? parsed.e164 : parsedGb.e164;
    if (!e164) return fail();

    const { data: learner } = await service
      .from("learners")
      .select("id, claimed_at, status, email, mobile_e164")
      .eq("mobile_e164", e164)
      .is("released_at", null)
      .maybeSingle();

    if (!learner || !learner.claimed_at || learner.status === "inactive") {
      return fail();
    }
    authEmail = learner.email ?? syntheticEmail(learner.mobile_e164);
  }

  if (!authEmail) return fail();

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: authEmail,
    password,
  });

  if (error || !data.session) return fail();

  return NextResponse.json({ ok: true });
}