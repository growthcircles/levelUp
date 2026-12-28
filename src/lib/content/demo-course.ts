/**
 * The single course this demo build ships.
 *
 * The production app is a course picker: a learner may hold several programmes,
 * and the home screen lists them all. This build is a focused demo of one
 * course, the merchandising ("Shelf Ready") programme, so the picker is narrowed
 * to that course and every other enrolment stays hidden.
 *
 * The course is matched by name rather than by id, because ids differ between
 * seed runs and between environments. The first choice is the configured name; a
 * shelf or merchandising name is the fallback, so a renamed or newly seeded
 * demo course is still recognised without a code change.
 */

/** The one built course by name, as it appears to the learner. */
export const DEMO_COURSE_NAME = "Essentials of Merchandising";

/** Any shelf, merchandising, van sales or b2b sales course is the demo course, however it is named. */
const DEMO_COURSE_PATTERN = /shelf|merchandis|van sales|van-sales|b2b sales|b2b-sales/i;

export function isDemoCourse(name: string): boolean {
  return (
    name.trim().toLowerCase() === DEMO_COURSE_NAME.toLowerCase() ||
    DEMO_COURSE_PATTERN.test(name)
  );
}

/**
 * Narrow a course list to the demo course.
 *
 * Returns every match, so the caller is never handed a card the demo does not
 * want shown. An empty result means the learner is not on the demo course, which
 * the home screen already renders as its empty state.
 */
export function selectDemoCourses<T extends { programmeName: string }>(
  courses: T[],
): T[] {
  return courses.filter((course) => isDemoCourse(course.programmeName));
}

/** The intro clip shown on the welcome screen, with its poster frame. */
export interface CourseIntroVideo {
  src: string;
  poster: string;
}

/**
 * The course introduction clip. One asset for the one demo course; when more
 * courses arrive this becomes a lookup keyed by course name.
 */
export const DEMO_COURSE_INTRO: CourseIntroVideo = {
  src: "/videos/opening_ver2.mp4",
  poster: "/videos/opening_ver2.jpg",
};

/**
 * Optional hosted source for the intro clip.
 *
 * Left null, the clip is served from the app through a native <video> element.
 * That is fully private and carries no third party, but it has no adaptive
 * streaming, so it can buffer on a weak connection.
 *
 * Set it to a Vimeo player embed URL to stream adaptively instead. For a
 * "Hide from Vimeo" (unlisted) video the URL must include the `h` token, for
 * example:
 *
 *   https://player.vimeo.com/video/123456789?h=abcdef123456&dnt=1
 *
 * Nothing else changes: the welcome screen reads whichever source is set here.
 */
export const VIMEO_INTRO_EMBED: string | null = null;

export type IntroVideoSource =
  | { kind: "vimeo"; embedUrl: string }
  | { kind: "file"; src: string; poster: string };

/** Which source the welcome screen plays: the hosted stream, else the file. */
export function introVideoSource(): IntroVideoSource {
  if (VIMEO_INTRO_EMBED) return { kind: "vimeo", embedUrl: VIMEO_INTRO_EMBED };
  return {
    kind: "file",
    src: DEMO_COURSE_INTRO.src,
    poster: DEMO_COURSE_INTRO.poster,
  };
}
