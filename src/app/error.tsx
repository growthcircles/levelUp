"use client";

import { ScreenError } from "../components/learner/ScreenError.tsx";

/**
 * AC-106: the root error boundary, so any failure below it still gets a real
 * screen with a retry, rather than the browser's default white page.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ScreenError error={error} reset={reset} what="LevelUp" />;
}