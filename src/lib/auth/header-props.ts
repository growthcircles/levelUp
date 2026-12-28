import "server-only";

import { greetingIn, longDateIn } from "../domain/orgtime.ts";
import type { LearnerHome } from "../services/learner-home.ts";

/**
 * Header props for a learner screen.
 *
 * Every screen renders the same header, so the props are built the same way in
 * one place. A screen that cannot load the home data still gets a greeting and
 * date, just without the chips.
 */
export function learnerHeaderProps(
  learner: { timezone: string },
  home: LearnerHome | null,
): {
  greeting: string;
  name?: string;
  dateLabel: string;
  points?: number;
  streak?: number;
} {
  return {
    greeting: greetingIn(learner.timezone),
    ...(home ? { name: home.firstName } : {}),
    dateLabel: longDateIn(learner.timezone),
    ...(home ? { points: home.points, streak: home.streak.current } : {}),
  };
}