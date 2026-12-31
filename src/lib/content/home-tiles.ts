/**
 * The tiles the home screen renders.
 *
 * Both instances show the same tile design; only the list differs. The demo
 * instance shows the four fixed use-case tiles from the catalogue (only a
 * ready tile opens a course). Production lists the courses the learner is
 * actually enrolled on.
 */

import {
  USE_CASE_ART,
  USE_CASE_TILES,
  type UseCaseBadge,
} from "./usecase-catalogue.ts";
import type { LearnerCourses } from "../services/learner-courses.ts";

export interface HomeTile {
  /** Stable React key. */
  key: string;
  /** Badge shown on the tile, e.g. "LevelUp Forward". */
  badge: string;
  /** Tile title. */
  name: string;
  /** Null for a demo tile whose course does not exist yet. */
  href: string | null;
  /** 0-100, matching the tile's progress bar. */
  progress: number;
  /** "Day N · Continue where you left off", or null when not started. */
  resume: string | null;
  /** Tile hue — the fallback gradient when the artwork is missing. */
  hue: number;
  /** Full-bleed card artwork under `public/usecase/`. */
  art: string | null;
}

function progressPercent(
  dayOfProgramme: number,
  programmeWorkingDays: number,
): number {
  const total = Math.max(1, programmeWorkingDays);
  return Math.min(100, Math.max(0, Math.round((dayOfProgramme / total) * 100)));
}

/** Demo: the four use-case tiles; only a ready tile opens its course. */
export function demoHomeTiles(courses: LearnerCourses | null): HomeTile[] {
  return USE_CASE_TILES.map((tile) => {
    const look = USE_CASE_ART[tile.badge];
    if (tile.status !== "ready") {
      return {
        key: tile.key,
        badge: tile.badge,
        name: tile.name,
        href: null,
        progress: 0,
        resume: null,
        hue: look.hue,
        art: look.art,
      };
    }
    const bc = courses?.courses.find((c) => c.programmeName === tile.name);
    return {
      key: tile.key,
      badge: tile.badge,
      name: tile.name,
      href: bc ? `/courses/${bc.programmeId}` : "/home",
      progress: bc?.started
        ? progressPercent(bc.dayOfProgramme, bc.programmeWorkingDays)
        : 0,
      resume: bc?.started
        ? `Day ${bc.dayOfProgramme} · Continue where you left off`
        : null,
      hue: look.hue,
      art: look.art,
    };
  });
}

/** Production: one tile per programme the learner is enrolled on. */
export function productionHomeTiles(courses: LearnerCourses | null): HomeTile[] {
  return (courses?.courses ?? []).map((course) => {
    const badge: UseCaseBadge =
      course.mode === "rewind" ? "LevelUp Rewind" : "LevelUp Forward";
    const look = USE_CASE_ART[badge];
    return {
      key: course.programmeId,
      badge,
      name: course.programmeName,
      href: `/courses/${course.programmeId}`,
      progress: course.started
        ? progressPercent(course.dayOfProgramme, course.programmeWorkingDays)
        : 0,
      resume: course.started
        ? `Day ${course.dayOfProgramme} · Continue where you left off`
        : null,
      hue: look.hue,
      art: look.art,
    };
  });
}

/** The tile list for whichever instance this process is. */
export function homeTiles(
  isDemo: boolean,
  courses: LearnerCourses | null,
): HomeTile[] {
  return isDemo ? demoHomeTiles(courses) : productionHomeTiles(courses);
}
