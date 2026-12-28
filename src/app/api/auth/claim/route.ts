import { NextResponse } from "next/server";

import { AUTH_FAILURE_MESSAGE, checkPassword, hashSecret, normaliseClaimCode, verifySecret } from "../../../../lib/domain/credentials.ts";
import { syntheticEmail } from "../../../../lib/domain/mobile.ts";
import { parseIdentity } from "../../../../lib/domain/identity.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { LIMITS, rateLimit } from "../../../../lib/auth/rate-limit.ts";
import { normaliseForOrg } from "../../../../lib/auth/phones.ts";

interface Body {
  mobile?: unknown;
  claimCode?: unknown;
  password?: unknown;
}

function fail(): NextResponse {
  // One message and one status for every cause, so the response cannot be used
  // to discover whether a number is registered or a code is spent (AC-03).
  return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 400 });
}

/**
 * Claim an unclaimed learner record, 6.4.
 *
 * A valid, unused claim code plus a password of the learner's choosing creates
 * the credential and spends the code. The code is never a recovery secret
 * (1.6); recovery is an admin action.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail();
  }

  const rawIdentity =
    typeof body.mobile === "string"
      ? body.mobile
      : typeof (body as { identity?: unknown }).identity === "string"
        ? ((body as { identity?: string }).identity as string)
        : "";
  const codeRaw = typeof body.claimCode === "string" ? body.claimCode : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!rawIdentity || !codeRaw || !password) return fail();

  const limited = rateLimit(
    `claim:${rawIdentity.trim().toLowerCase()}`,
    LIMITS.loginPerNumber.limit,
    LIMITS.loginPerNumber.windowMs,
  );
  if (!limited.allowed) {
    return NextResponse.json({ error: AUTH_FAILURE_MESSAGE }, { status: 429 });
  }

  const service = createServiceClient();

  // An office worker is invited by email, a frontline learner by number. The
  // record is found whichever way it was entered.
  const identity = parseIdentity(rawIdentity);
  if (!identity) return fail();

  let learnerQuery;
  let e164: string | null = null;

  if (identity.kind === "email") {
    learnerQuery = service
      .from("learners")
      .select(
        "id, org_id, full_name, claimed_at, claim_code_hash, claim_code_used_at, released_at, status, email",
      )
      .eq("email", identity.email)
      .is("released_at", null)
      .maybeSingle();
  } else {
    // The organisation supplies the default country code, but we do not know the
    // org until the row is found, so try both a raw international parse and the
    // fallback to a common code.
    const attempts = [
      normaliseForOrg(identity.raw, "SA"),
      normaliseForOrg(identity.raw, "GB"),
      normaliseForOrg(identity.raw, null),
    ].filter((r) => r.ok && r.e164);

    const found = attempts[0]?.e164 ?? null;
    if (!found) return fail();
    e164 = found;

    learnerQuery = service
      .from("learners")
      .select(
        "id, org_id, full_name, claimed_at, claim_code_hash, claim_code_used_at, released_at, status",
      )
      .eq("mobile_e164", found)
      .is("released_at", null)
      .maybeSingle();
  }

  const { data: learner } = await learnerQuery;

  if (!learner) return fail();
  if (learner.claimed_at) return fail();
  if (learner.claim_code_used_at) return fail();
  if (learner.status === "inactive") return fail();

  const storedHash = learner.claim_code_hash as string | null;
  if (!storedHash) return fail();

  const typedCode = normaliseClaimCode(codeRaw);
  if (!verifySecret(typedCode, storedHash)) return fail();

  const pw = checkPassword(password, {
    mobileE164: e164 ?? undefined,
    name: (learner.full_name as string) ?? undefined,
  });
  if (!pw.ok) {
    // The password rule is the only failure we explain, because it is guidance
    // rather than a fact about the record.
    return NextResponse.json({ error: pw.reason }, { status: 400 });
  }

  // Create the auth user. For an email learner the real address is used, so
// password reset mail can reach them. For a mobile learner the synthetic address
// is used because no mail is ever sent, so it is pre-confirmed.
  const claimEmail =
    identity.kind === "email" ? identity.email : syntheticEmail(e164 as string);

  const { data: created, error: createError } = await service.auth.admin.createUser({
    email: claimEmail,
    password,
    email_confirm: true,
    user_metadata: {
      learner_id: learner.id,
      ...(e164 ? { mobile: e164 } : { email: claimEmail }),
    },
  });

  if (createError || !created.user) {
    // An existing auth user with no claimed learner row means the data is out of
    // step. Fail closed and let an admin resolve it.
    console.error("claim: could not create user", createError?.message);
    return fail();
  }

  const { error: updateError } = await service
    .from("learners")
    .update({
      auth_user_id: created.user.id,
      claim_code_used_at: new Date().toISOString(),
      claimed_at: new Date().toISOString(),
      status: "active",
    })
    .eq("id", learner.id);

  if (updateError) {
    // Roll the auth user back so a half-claimed record cannot exist.
    await service.auth.admin.deleteUser(created.user.id);
    console.error("claim: could not update learner", updateError.message);
    return fail();
  }

  // Re-hash the password into the unused column so the record is self contained
  // if auth is ever migrated. The spec keeps this column (4.2); it is not used
  // for authentication today.
  await service
    .from("learners")
    .update({ password_hash: hashSecret(password) })
    .eq("id", learner.id);

  return NextResponse.json({ ok: true });
}