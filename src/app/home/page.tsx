// UNIQUE_MARKER_12345
import type { ComponentType } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { listLearnerCourses } from "../../lib/services/learner-courses.ts";
import { selectDemoCourses } from "../../lib/content/demo-course.ts";
import { DEMO_COURSES } from "../../lib/content/demo-catalogue.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import {
  BulbIcon,
  ClipboardCheckIcon,
  PinIcon,
  SparkleIcon,
  UsersIcon,
} from "../../components/ui/Icons.tsx";

/** A deterministic hue per course so every card reads as its own colour. */
function courseHue(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
}

type TopicIcon = ComponentType<{ size?: number }>;

/** A fixed icon per course, so the four subjects read as four shapes rather
 *  than the same picture recoloured. */
const ICON_BY_KEY: Record<string, TopicIcon> = {
  merchandising: ClipboardCheckIcon,
  "van-sales": PinIcon,
  "b2b-sales": UsersIcon,
  marketing: SparkleIcon,
};

/**
 * Home: the course catalogue.
 *
 * The demo shows four courses. Only Essentials of Merchandising is built, so its
 * card opens the course; the other three are shown without detail. The list is fixed in
 * lib/content/demo-catalogue.ts rather than read from the learner's enrolments,
 * so every sign in lands here on the same four cards.
 */
export default async function HomePage() {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);
  // The one built course, resolved to the programme the learner is enrolled on,
  // so its card can open the flow. The other cards need no database row.
  const courses = await listLearnerCourses(learner.learnerId, today);
  const builtCourses = courses ? selectDemoCourses(courses.courses) : [];
  const builtCourse = builtCourses[0];

  // The greeting carries the learner's name, so the header keeps only the date.
  const headerProps = { ...learnerHeaderProps(learner, null), greeting: "" };

  return (
    <>
      <AppHeader {...headerProps} />
      <main className="shell">
        <h1 style={{ fontSize: 30, lineHeight: 1.18, marginBottom: 8 }}>
          Welcome, {courses?.firstName ?? "there"}
        </h1>
        <p className="lede" style={{ marginBottom: 20 }}>
          These are the courses assigned to you. Tap a course to begin.
        </p>

        <section className="course-picker" aria-label="Your courses">
          {DEMO_COURSES.map((course) => {
            const Icon = ICON_BY_KEY[course.key] ?? BulbIcon;
            const hue = courseHue(course.name);
            // Darkened stops keep the white icon, title and % above 4.5 contrast
            // on every hue, including the yellows.
            const gradient = `linear-gradient(160deg, hsl(${hue} 58% 26%), hsl(${hue} 52% 32%))`;

            // Only the merchandising course is linked/activable; the others are
            // visible and colourful but non‑clickable.
            if (course.key === "merchandising" || course.key === "b2b-sales") {
              const bc = courses?.courses.find((c) => c.programmeName === course.name);
              const total = Math.max(1, bc?.programmeWorkingDays ?? 10);
              const progress = bc?.started
                ? Math.min(
                    100,
                    Math.max(0, Math.round((bc.dayOfProgramme / total) * 100)),
                  )
                : 0;
              return (
                <Link
                  key={course.key}
                  href={bc ? `/courses/${bc.programmeId}` : "/home"}
                  className="course-tile"
                  style={{ background: gradient }}
                  aria-label={`${course.name}, ${course.path === "forward" ? "LevelUp Forward" : "LevelUp Rewind"}, ${progress}% complete`}
                >
                  <span className="course-tile-path">
                    {course.path === "forward" ? "LevelUp Forward" : "LevelUp Rewind"}
                  </span>
                  <span className="course-tile-icon" aria-hidden="true">
                    <Icon size={44} />
                  </span>
                  <span className="course-tile-name">{course.name}</span>
                  <span className="course-tile-progress" aria-hidden="true">
                    <span className="course-tile-bar">
                      <span
                        className="course-tile-bar-fill"
                        style={{ width: `${progress}%` }}
                      />
                    </span>
                    <span className="course-tile-pct">{progress}%</span>
                  </span>
                </Link>
              );
            }

            // Other courses: visible and colourful, but not linked.
            return (
              <div
                key={course.key}
                className="course-tile"
                style={{ background: gradient, pointerEvents: "none" }}
                aria-label={`${course.name}, ${course.path === "forward" ? "LevelUp Forward" : "LevelUp Rewind"}`}
              >
                <span className="course-tile-path">
                  {course.path === "forward" ? "LevelUp Forward" : "LevelUp Rewind"}
                </span>
                <span className="course-tile-icon" aria-hidden="true">
                  <Icon size={44} />
                </span>
                <span className="course-tile-name">{course.name}</span>
              </div>
            );
          })}
        </section>
      </main>
      <BottomNav current="home" />
    </>
  );
}
