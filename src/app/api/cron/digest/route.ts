import { NextResponse } from "next/server";

import { cronAuthorised, unauthorised } from "../../../../lib/auth/cron.ts";
import { sendEmail } from "../../../../lib/email/send.ts";
import { digestEligibility } from "../../../../lib/domain/reporting.ts";
import { loadCohortDigest } from "../../../../lib/services/reporting.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";

/**
 * Send the client digest, 6.11.
 *
 * The figures come from the same module the admin screens read, so the email
 * and the screen cannot disagree. It carries no learner names, and the
 * limitations block is on every one.
 *
 * Guarded by the cron secret because it sends mail to clients.
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (!cronAuthorised(request)) return unauthorised();

  const service = createServiceClient();

  // The period is the last 14 days, which is the pilot digest cadence.
  const periodEnd = new Date();
  const periodStart = new Date(periodEnd.getTime() - 13 * 86_400_000);

  const results: Array<{
    cohortId: string;
    sent: number;
    skipped: number;
    reason?: string;
  }> = [];

  try {
    const today = periodEnd.toISOString().slice(0, 10);
    const { data: cohorts, error } = await service
      .from("cohorts")
      .select("id, org_id")
      .eq("status", "live")
      .lte("window_start", today);

    if (error) throw new Error(error.message);

    for (const cohort of cohorts ?? []) {
      const cohortId = cohort.id as string;

      const { data: contacts } = await service
        .from("org_contacts")
        .select("email, digest_frequency")
        .eq("org_id", cohort.org_id as string)
        .neq("digest_frequency", "off");

      const loaded = await loadCohortDigest(cohortId, periodStart, periodEnd);

      const eligibility = digestEligibility({
        contactCount: contacts?.length ?? 0,
        hasActivity: loaded?.activity ?? false,
      });

      if (!eligibility.send || !loaded) {
        if ((contacts?.length ?? 0) === 0) {
          console.warn(`[cron] digest skipped for cohort ${cohortId}: no contacts`);
        }
        results.push({
          cohortId,
          sent: 0,
          skipped: contacts?.length ?? 0,
          reason: eligibility.reason ?? "Nothing to report",
        });
        continue;
      }

      let sent = 0;
      for (const contact of contacts ?? []) {
        const outcome = await sendEmail({
          to: contact.email as string,
          subject: loaded.digest.subject,
          text: loaded.digest.text,
          html: loaded.digest.html,
        });
        if (outcome.sent) sent += 1;
      }

      results.push({
        cohortId,
        sent,
        skipped: (contacts?.length ?? 0) - sent,
        ...(sent === 0
          ? { reason: "Delivery is not configured, so nothing was sent." }
          : {}),
      });
    }

    return NextResponse.json({
      ok: true,
      cohorts: cohorts?.length ?? 0,
      results,
    });
  } catch (error) {
    console.error("[cron] digest failed", error);
    return NextResponse.json(
      { error: "The digest job failed. It will retry on the next run." },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";