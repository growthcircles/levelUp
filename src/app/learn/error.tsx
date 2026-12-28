"use client";

import { ScreenError } from "../../components/learner/ScreenError.tsx";

/**
 * AC-106: every screen shows an error state with a retry.
 *
 * The boundary is a client component by Next's design, because `reset` only
 * exists on the client.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ScreenError error={error} reset={reset} what="getting today's DailyChallenge ready" />;
}
