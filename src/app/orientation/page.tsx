import { redirect } from "next/navigation";

import { currentLearner } from "../../lib/auth/session.ts";
import { OrientationScreen } from "./OrientationScreen.tsx";

/**
 * Orientation, 5.1.4.
 *
 * Shown once, before the learner's first DailyChallenge. The screen must contain: what
 * this is, that it is one DailyChallenge a day, how long it takes, and that it is not an
 * exam. 5.10.9 adds the reason confidence is asked, in one line, and 8.9 asks for
 * the daily commitment in plain words.
 *
 * A learner who has already seen it is sent to Today, so a bookmark or a back
 * button cannot trap them here. Profile links with ?again=1 to read it a second
 * time, in which case Start simply returns them to Today.
 */
export default async function OrientationPage({
  searchParams,
}: {
  searchParams: Promise<{ again?: string }>;
}) {
  const { again } = await searchParams;
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const reviewing = again === "1";
  if (learner.orientationSeen && !reviewing) redirect("/home");

  return (
    <OrientationScreen
      firstName={learner.fullName.split(" ")[0] ?? ""}
      reviewing={reviewing}
    />
  );
}
