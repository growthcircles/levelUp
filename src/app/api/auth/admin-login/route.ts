import { NextResponse } from "next/server";

import { AUTH_FAILURE_MESSAGE } from "../../../../lib/domain/credentials.ts";
import { createClient } from "../../../../lib/supabase/server.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { LIMITS, rateLimit } from "../../../../lib/auth/rate-limit.ts";

interface Body {
  email?: unknown;
  password?: unknown;
}

function fail(): NextResponse {
  // One message for every cause, so the response cannot be used to discover
  // whether an admin account exists (AC-03).
  return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 400 });
}

/**
 * Admin sign-in, 3.1.
 *
 * Admins use email and password. A successful sign-in also requires an active
 * `admins` row joined on the auth user id, and an MFA secret on that row, because
 * 3.1 requires multi-factor authentication for every admin role.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail();
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) return fail();

  const byEmail = rateLimit(
    `admin-login:${email.toLowerCase()}`,
    LIMITS.loginPerNumber.limit,
    LIMITS.loginPerNumber.windowMs,
  );
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const byIp = rateLimit(
    `admin-login-ip:${ip}`,
    LIMITS.loginPerIp.limit,
    LIMITS.loginPerIp.windowMs,
  );
  if (!byEmail.allowed || !byIp.allowed) {
    return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 429 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user) return fail();

  const service = createServiceClient();
  const { data: admin } = await service
    .from("admins")
    .select("id, role, status, mfa_secret")
    .eq("auth_user_id", data.user.id)
    .maybeSingle();

  // Not an admin, suspended, or no MFA enrolled. Sign the session out so a
  // learner session cannot linger from this route.
  if (!admin || admin.status !== "active" || !admin.mfa_secret) {
    await supabase.auth.signOut();
    if (admin && !admin.mfa_secret) {
      return NextResponse.json(
        {
          error:
            "This account has no multi-factor authentication enrolled, so it cannot be used for admin access yet.",
        },
        { status: 403 },
      );
    }
    return fail();
  }

  await service.from("admins").update({ last_login_at: new Date().toISOString() }).eq("id", admin.id);

  return NextResponse.json({ ok: true, role: admin.role });
}