import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { currentAdmin, navigationFor } from "../../lib/auth/admin.ts";

export const metadata: Metadata = {
  title: "LevelUp admin",
};

/** Labels for the capabilities that appear in the navigation. */
const NAV_LABELS: Record<string, string> = {
  view_aggregate_reporting: "Portfolio",
  edit_programme: "Programmes",
  publish_question: "Publish",
  review_evidence: "Review",
  create_cohort: "Cohorts",
  import_learners: "Learners",
  boost_topic: "Gaps",
  create_organisation: "Organisations",
  release_mobile_number: "Numbers",
};

/**
 * Admin shell.
 *
 * The navigation is built from the permission matrix rather than from a fixed
 * list, so an interface never offers a control that the matrix would refuse
 * (3.2). A reviewer sees Review and Portfolio; an author sees Programmes.
 */
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const admin = await currentAdmin();

  if (!admin) {
    return (
      <div className="admin-shell">
        <header className="admin-bar">
          <span className="admin-brand">LevelUp</span>
        </header>
        <main className="shell">
          <p className="eyebrow">Admin</p>
          <h1>Not signed in</h1>
          <p className="muted">
            Admin access needs an email, a password and multi-factor
            authentication.
          </p>
          <Link className="btn btn-primary" href="/operator">
            Sign in
          </Link>
          <p className="muted">
            If you are a learner, your app is at <Link href="/login">/login</Link>.
          </p>
        </main>
      </div>
    );
  }

  const nav = navigationFor(admin);

  return (
    <div className="admin-shell">
      <header className="admin-bar">
        <Link className="admin-brand" href="/admin">
          LevelUp
        </Link>
        <nav className="admin-nav" aria-label="Admin">
          {nav.map((capability) => (
            <Link
              key={capability}
              href={`/admin/${capability.replace(/_/g, "-")}`}
            >
              {NAV_LABELS[capability] ?? capability}
            </Link>
          ))}
        </nav>
        <span className="admin-who">
          {admin.role.replace(/_/g, " ")} · {admin.email}
        </span>
      </header>
      {children}
    </div>
  );
}

export { redirect };
// Admin screens read the session, so they are never prerendered.
export const dynamic = "force-dynamic";
