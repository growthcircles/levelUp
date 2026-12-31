import Link from "next/link";

import { currentAdmin, type CurrentAdmin } from "../../lib/auth/admin.ts";
import { isAllowed, type Capability } from "../../lib/domain/permissions.ts";
import { createServiceClient } from "../../lib/supabase/service.ts";
import { DemoResetButton } from "../../components/admin/DemoResetButton.tsx";
import { isDemoInstance } from "../../lib/config/instance.ts";

interface OrgRow {
  id: string;
  name: string;
  contract_end: string;
  cohorts: Array<{
    id: string;
    status: string;
    mode: string;
    start_date: string;
    window_end: string;
    programme: { name: string } | null;
  }>;
}

/**
 * Portfolio, 5.8.8 and 6.9.
 *
 * The only screen where cohort against cohort comparison appears. Reading it
 * needs the aggregate reporting capability, and an author only sees the
 * organisations granted to them.
 */
async function loadOrganisations(admin: CurrentAdmin): Promise<OrgRow[]> {
  const service = createServiceClient();

  let query = service
    .from("organisations")
    .select(
      `id, name, contract_end,
       cohorts(id, status, mode, start_date, window_end, programme:programmes(name))`,
    )
    .order("name", { ascending: true });

  // 3.3.3: an author reads only granted organisations. The database enforces
  // this too, but the filter keeps the query honest rather than relying on RLS
  // to hide rows after the fact.
  if (admin.role !== "super_admin" && admin.grantedOrgIds.length > 0) {
    query = query.in("id", admin.grantedOrgIds);
  }

  const { data, error } = await query;
  if (error) {
    console.error("portfolio query failed", error.message);
    return [];
  }
  return (data ?? []) as unknown as OrgRow[];
}

function daysUntil(date: string): number {
  const target = new Date(`${date}T00:00:00.000Z`).getTime();
  return Math.round((target - Date.now()) / 86_400_000);
}

export default async function AdminDashboard() {
  const admin = await currentAdmin();
  if (!admin) return null;

  const canSeePortfolio = isAllowed(
    { role: admin.role, grantedOrgIds: admin.grantedOrgIds },
    "view_aggregate_reporting",
    { orgId: admin.grantedOrgIds[0] },
  );

  if (!canSeePortfolio) {
    return (
      <main className="shell">
        <p className="eyebrow">Admin</p>
        <h1>No portfolio access</h1>
        <p className="muted">
          Your role does not include aggregate reporting. Use the review queue if
          you are here to check evidence.
        </p>
        <Link className="btn btn-primary" href="/admin/review-evidence">
          Go to the review queue
        </Link>
      </main>
    );
  }

  const organisations = await loadOrganisations(admin);

  const liveCohorts = organisations.flatMap((o) =>
    o.cohorts
      .filter((c) => c.status === "live")
      .map((c) => ({ ...c, orgName: o.name })),
  );

  const closingSoon = organisations.filter((o) => {
    const d = daysUntil(o.contract_end);
    return d >= 0 && d <= 30;
  });

  const capacityUsed = liveCohorts.length;

  return (
    <main className="shell">
      <p className="eyebrow">Portfolio</p>
      <h1>Organisations</h1>
      <p className="muted">
        {organisations.length} organisations, {liveCohorts.length} live cohorts.
        {capacityUsed > 0
          ? " Each cohort is capped at 150 learners by the commercial terms."
          : ""}
      </p>

      {closingSoon.length > 0 ? (
        <section className="card card-error">
          <h2>Contracts ending within 30 days</h2>
          <ul className="list">
            {closingSoon.map((o) => (
              <li key={o.id}>
                <span className="cross" aria-hidden="true">
                  !
                </span>
                <span>
                  <strong>{o.name}</strong>
                  <br />
                  <span className="muted">
                    Ends {o.contract_end} ({daysUntil(o.contract_end)} days)
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {organisations.length === 0 ? (
        <section className="card">
          <h2>No organisations yet</h2>
          <p className="muted">
            Create an organisation before a cohort, because a cohort belongs to
            one and inherits its timezone and working days.
          </p>
        </section>
      ) : (
        organisations.map((org) => (
          <section className="card" key={org.id}>
            <h2>{org.name}</h2>
            <p className="muted">
              Contract ends {org.contract_end} ({daysUntil(org.contract_end)} days)
            </p>
            {org.cohorts.length === 0 ? (
              <p className="muted">No cohorts yet.</p>
            ) : (
              <ul className="list">
                {org.cohorts.map((cohort) => (
                  <li key={cohort.id}>
                    <span
                      className={cohort.status === "live" ? "tick" : "cross"}
                      aria-hidden="true"
                    >
                      {cohort.status === "live" ? "✓" : "○"}
                    </span>
                    <span>
                      <strong>{cohort.programme?.name ?? "Unknown programme"}</strong>
                      <br />
                      <span className="muted">
                        {cohort.mode}, starts {cohort.start_date}, window closes{" "}
                        {cohort.window_end}, {cohort.status}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}

      {isDemoInstance() ? <DemoResetButton /> : null}

      <p className="muted">
        Customer facing reports carry no learner names. Level, points and streak
        never appear in them (5.1.2).
      </p>
    </main>
  );
}

/** Capabilities this screen requires, so the guard and the page cannot drift. */
export const REQUIRES: Capability[] = ["view_aggregate_reporting"];
// Admin screens read the session, so they are never prerendered.
export const dynamic = "force-dynamic";
