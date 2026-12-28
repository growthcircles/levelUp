import { NextResponse } from "next/server";

import { cronAuthorised, unauthorised } from "../../../../lib/auth/cron.ts";
import { runCohortClose } from "../../../../lib/services/cohort-close.ts";

/**
 * Nightly cohort close, 4.4.6 to 4.4.9.
 *
 * Freezes every cohort whose window closed yesterday, then stores its final
 * summary once. Runs before the digest so Monday's email reads a stored figure
 * rather than recomputing one.
 *
 * Idempotent: a cohort already summarised is skipped, so a retry or an overlap
 * cannot overwrite a published number.
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (!cronAuthorised(request)) return unauthorised();

  const run = await runCohortClose();

  return NextResponse.json({
    ok: run.errors.length === 0,
    frozen: run.frozen,
    summarised: run.summarised,
    cohorts: run.cohorts.map((c) => ({
      cohortId: c.cohortId,
      programme: c.programmeName,
      summaryOn: c.summaryOn,
    })),
    errors: run.errors,
  });
}