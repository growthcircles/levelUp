import { NextResponse } from "next/server";
import { createHash } from "node:crypto";

import { AUTH_FAILURE_MESSAGE, checkPassword } from "../../../../lib/domain/credentials.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Complete a password reset.
 *
 * The token is checked, spent and the password replaced in that order, and the
 * token is marked used before the password call so a replayed request cannot
 * succeed twice.
 *
 * The learner's Supabase password is updated with the admin API rather than a
 * recovery session, because the reset link may be opened on a different device
 * from the one that asked for it.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: { token?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { token?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!token || !password) {
    return NextResponse.json(
      { error: "This link is not valid. Ask your supervisor for a new one." },
      { status: 400 },
    );
  }

  const check = checkPassword(password, {});
  if (!check.ok) {
    return NextResponse.json(
      { error: check.reason ?? "Choose a different password." },
      { status: 400 },
    );
  }

  const service = createServiceClient();

  const { data: row } = await service
    .from("password_resets")
    .select("id, learner_id, expires_at, used_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();

  if (!row) {
    return NextResponse.json(
      { error: "This link has already been used or has expired. Ask for a new one." },
      { status: 400 },
    );
  }

  if (row.used_at) {
    return NextResponse.json(
      { error: "This link has already been used. Ask for a new one." },
      { status: 400 },
    );
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { error: "This link has expired. Ask for a new one." },
      { status: 400 },
    );
  }

  // Spend the token first. If the password update then fails, the learner needs
  // a new link rather than a token that still works.
  const { error: spendError } = await service
    .from("password_resets")
    .update({ used_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("used_at", null);

  if (spendError) {
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }

  const { data: learner } = await service
    .from("learners")
    .select("id, email, mobile_e164, auth_user_id")
    .eq("id", row.learner_id)
    .maybeSingle();

  if (!learner?.auth_user_id) {
    return NextResponse.json(
      { error: "This account is not set up for email reset. Ask your supervisor." },
      { status: 400 },
    );
  }

  const { error: updateError } = await service.auth.admin.updateUserById(
    learner.auth_user_id,
    { password },
  );

  if (updateError) {
    console.error("password update failed", updateError.message);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}