import Link from "next/link";

import { LogoLockup } from "../components/ui/Icons.tsx";

/**
 * A screen that does not exist.
 *
 * Styled rather than left to the framework default, for the same reason as the
 * error state: a bare panel is indistinguishable from a broken app.
 */
export default function NotFound() {
  return (
    <main className="shell login-shell">
      <div className="login-brand">
        <LogoLockup height={32} />
      </div>

      <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 8 }}>
        That page is not here
      </h1>
      <p className="muted">
        The link may be old, or the page may have moved. Everything you need is on
        the Today screen.
      </p>

      <p className="fine-print">
        <Link href="/home">Go to today</Link>
      </p>
    </main>
  );
}