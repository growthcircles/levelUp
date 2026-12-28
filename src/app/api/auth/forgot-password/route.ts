import { NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";

import { createServiceClient } from "../../../../lib/supabase/service.ts";
import {
  emailConfigured,
  passwordResetEmail,
  sendEmail,
} from "../../../../lib/email/sender.ts";
import { LIMITS, rateLimit } from "../../../../lib/auth/rate-limit.ts";

/** Fifteen minutes: long enough to find the mail, short enough to be safe. */
const TOKEN_MINUTES = 15;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Request a password reset.
 *
 * Always answers the same way, whether or not the address is registered. A
 * different response for a known address would turn this endpoint into a way to
 * discover who is on a roster (AC-03).
 *
 * Only learners with a real email address can reset this way. A frontline
 * learner has no mailbox, so their supervisor issues a new claim code, which is
 * the documented fallback.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const generic = NextResponse.json({ ok: true });

  let body: { email?: unknown };
  try {
    body = (await request.json()) as { email?: unknown };
  } catch {
    return generic;
  }

  const raw = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!raw) return generic;

  // Reset requests are cheap to send and expensive to abuse, so they are limited
  // by address and by IP.
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const byEmail = rateLimit(
    `reset:${raw}`,
    LIMITS.loginPerNumber.limit,
    LIMITS.loginPerNumber.windowMs,
  );
  const byIp = rateLimit(
    `reset-ip:${ip}`,
    LIMITS.loginPerIp.limit,
    LIMITS.loginPerIp.windowMs,
  );
  if (!byEmail.allowed || !byIp.allowed) return generic;

  // Without a mail provider nothing can be sent, so there is no point writing a
  // token nobody will ever use. Report the truth in the server log.
  if (!emailConfigured()) {
    console.error("password reset requested but email is not configured");
    return generic;
  }

  const service = createServiceClient();

  const { data: learner } = await service
    .from("learners")
    .select("id, full_name, email, claimed_at, status")
    .eq("email", raw)
    .is("released_at", null)
    .maybeSingle();

  if (!learner?.email || !learner.claimed_at || learner.status === "inactive") {
    return generic;
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TOKEN_MINUTES * 60_000).toISOString();

  // Any earlier token dies when a new one is issued, so two links in an inbox
  // cannot both work.
  await service
    .from("password_resets")
    .update({ used_at: new Date().toISOString() })
    .eq("learner_id", learner.id)
    .is("used_at", null);

  const { error: insertError } = await service.from("password_resets").insert({
    learner_id: learner.id,
    token_hash: hashToken(token),
    expires_at: expiresAt,
    requested_ip: ip,
  });

  if (insertError) {
    console.error("could not store reset token", insertError.message);
    return generic;
  }

  // The link must point at the host the learner actually used. The request origin
  // is always right for this route, so it wins; the env var is only a fallback for
  // a context with no request. A stale NEXT_PUBLIC_APP_URL once risked sending a
  // reset link to localhost, which is a dead end for a learner on a phone.
  const appUrl =
    new URL(request.url).origin ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "";
  const link = `${appUrl}/reset-password?token=${token}`;

  const message = passwordResetEmail({
    name: learner.full_name,
    link,
    minutesValid: TOKEN_MINUTES,
  });

  const sent = await sendEmail({
    to: learner.email,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });

  if (!sent.ok) {
    console.error("reset email failed", sent.reason);
  }

  return generic;
}

export { TOKEN_MINUTES, hashToken };