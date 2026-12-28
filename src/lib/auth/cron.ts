import "server-only";

import { NextResponse } from "next/server";

/**
 * Guard for the scheduled endpoints.
 *
 * Vercel signs cron invocations with a bearer secret. Without this check the
 * endpoints would be open to anyone, and `/api/cron/digest` would send mail to
 * every client contact on request.
 */
export function cronAuthorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    // No secret configured means the job is not deployable. Refuse rather than
    // run unauthenticated.
    console.error("[cron] CRON_SECRET is not set, refusing to run");
    return false;
  }
  const header = request.headers.get("authorization");
  return header === `Bearer ${secret}`;
}

export function unauthorised(): NextResponse {
  return NextResponse.json({ error: "Not authorised" }, { status: 401 });
}

export function notConfigured(what: string): NextResponse {
  return NextResponse.json(
    { error: `${what} is not configured on this deployment.` },
    { status: 503 },
  );
}