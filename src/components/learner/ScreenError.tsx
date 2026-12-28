"use client";

import Link from "next/link";
import { useEffect } from "react";

import { ArrowInlineIcon, LogoLockup } from "../ui/Icons.tsx";

/**
 * The state shown when a screen fails, AC-106.
 *
 * Three things, in this order:
 *
 *   1. say what happened, in words a learner can act on
 *   2. offer a retry, because most failures are a dropped signal
 *   3. offer a way out, because a learner must never be stuck
 *
 * The technical detail is deliberately not shown. A stack trace helps nobody on a
 * phone in a stockroom, so it goes to the console instead and the learner sees one
 * plain sentence.
 *
 * This is a client component because Next's error boundary passes it a `reset`
 * function, which only exists on the client.
 */
export function ScreenError({
  error,
  reset,
  what = "this screen",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  what?: string;
}) {
  useEffect(() => {
    // The one place the detail belongs.
    console.error(`Failed to load ${what}`, error);
  }, [error, what]);

  return (
    <main className="shell login-shell" role="alert">
      <div className="login-brand">
        <LogoLockup height={32} />
      </div>

      <div className="verdict" style={{ marginTop: 8 }}>
        <span className="verdict-icon verdict-wrong" aria-hidden="true">
          !
        </span>
        <strong>That did not load</strong>
      </div>

      <p className="muted">
        Something went wrong loading {what}. Your answers so far are safe. Check
        your connection and try again.
      </p>

      <button type="button" className="btn-gradient" onClick={reset}>
        Try again <ArrowInlineIcon size={18} />
      </button>

      <p className="fine-print" style={{ marginTop: 12 }}>
        Still stuck? Close the app and open it again, or ask your supervisor.
      </p>

      <p className="fine-print">
        <Link href="/home">Back to today</Link>
      </p>
    </main>
  );
}