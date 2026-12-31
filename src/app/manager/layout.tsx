import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { isDemoInstance } from "../../lib/config/instance.ts";

export const metadata: Metadata = {
  title: "LevelUp · Team progress",
  robots: { index: false, follow: false },
};

/**
 * Standalone manager webpage shell: no learner app bar, no bottom navigation,
 * no learner session. Managers open it like any other web page.
 *
 * Open without sign-in on the local demo instance only (APP_INSTANCE=demo).
 * Any other deployment shows a locked message instead of the dashboard, so a
 * production build cannot expose learner names and assessment scores by URL.
 */
export default function ManagerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const open = isDemoInstance();

  return (
    <div className="manager-page">
      <header className="manager-bar">
        <Link
          className="manager-brand"
          href="/manager"
          aria-label="LevelUp team progress"
        >
          <Image
            className="manager-logo"
            src="/brand/levelup-lockup@2x.png"
            alt="LevelUp by Gameplan"
            width={160}
            height={56}
            priority
          />
          <span className="manager-tagline">Team progress</span>
        </Link>
      </header>
      {open ? (
        children
      ) : (
        <main className="manager-shell">
          <p className="eyebrow">Team progress</p>
          <h1>Available on the demo instance only</h1>
          <p className="muted">
            The manager dashboard runs without sign-in for local demos. It is
            not available on this deployment.
          </p>
        </main>
      )}
    </div>
  );
}

export const dynamic = "force-dynamic";

