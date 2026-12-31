import { isOnboardCourse } from "./onboard-course.ts";
import { isSprintCourse } from "./sprint-course.ts";
import { USE_CASE_ART, type UseCaseBadge } from "./usecase-catalogue.ts";

/**
 * Resolve the LevelUp use-case badge for a course from its name and mode.
 *
 * The badge picks the landing-card colour via `USE_CASE_ART`: Onboard is blue
 * (222), Sprint purple (274), Rewind teal (183), Forward red (6). Onboard and
 * Sprint are recognised by programme name, the rest by course mode.
 */
export function courseUseCaseBadge(
  course:
    | { programmeName?: string | null; mode?: "forward" | "rewind" }
    | null
    | undefined,
): UseCaseBadge {
  if (!course) return "LevelUp Forward";
  const name = course.programmeName ?? undefined;
  if (isOnboardCourse(name)) return "LevelUp Onboard";
  if (isSprintCourse(name)) return "LevelUp Sprint";
  if (course.mode === "rewind") return "LevelUp Rewind";
  return "LevelUp Forward";
}

/** Use-case hue (the landing-card colour) for a course: Forward red 6, Rewind
 * teal 183, Onboard blue 222, Sprint purple 274. */
export function courseUseCaseHue(
  course:
    | { programmeName?: string | null; mode?: "forward" | "rewind" }
    | null
    | undefined,
): number {
  return USE_CASE_ART[courseUseCaseBadge(course)].hue;
}
