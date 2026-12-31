import Link from "next/link";
import type { CSSProperties } from "react";

import { ArrowInlineIcon } from "../ui/Icons.tsx";
import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";

/**
 * The course welcome screen (new design).
 *
 * Shows the course intro copy with lesson preview and a CTA. Forward courses
 * normally lead to the intro video before the pre-course assessment; an
 * image-only course (LevelUp Sprint) has no video, so it goes straight to the
 * assessment.
 *
 * A server component: no interactive state, no JavaScript in learner bundle.
 */
export function CourseWelcome({
  courseId,
  courseName,
  mode,
  lessons = [],
  firstLessonId = null,
  imageOnly = false,
  onboard = false,
}: {
  courseId: string;
  courseName: string;
  /** True once the learner has answered anything. */
  started?: boolean;
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: "forward" | "rewind";
  /** The course's lessons (name + whether it is built yet), for the preview. */
  lessons?: Array<{ name: string; inactive: boolean }>;
  /** The first lesson id, so image-only/onboard courses can deep-link to it. */
  firstLessonId?: string | null;
  /** Image-only course (LevelUp Sprint): no intro video, straight to the pre-course check. */
  imageOnly?: boolean;
  /** LevelUp Onboard course (Hospitality Onboarding): its own copy, straight to lessons. */
  onboard?: boolean;
}) {
  const isRewind = mode === "rewind";

  // Determine the LevelUp product badge and its visual identity (hue + artwork)
  const badge = imageOnly
    ? "LevelUp Sprint"
    : onboard
    ? "LevelUp Onboard"
    : isRewind
    ? "LevelUp Rewind"
    : "LevelUp Forward";
  const { hue } = USE_CASE_ART[badge];
  const lessonRows =
    lessons.length > 0
      ? lessons
      : [
          { name: "Managing Our Products", inactive: false },
          { name: "Managing Our Stocks", inactive: true },
          { name: "Managing Promotions", inactive: true },
          { name: "Managing Relationships", inactive: true },
        ];

  const lede = imageOnly
    ? "Relivon Rapid 650 is the newest addition to the Relivon range. This one-week sprint gets you launch-ready: the product, its packs, how to display it and how it beats the competition."
    : isRewind
      ? "You've attended the training for this course. We're using this course to reinforce what you already know, and to refresh the material."
      : onboard
        ? "Welcome to the team! The next four weeks are your start with us — one gentle week at a time: welcome and our guest promise, your role and your week, the people around you, and your first 100 days."
        : "This course teaches the fundamentals of merchandising and why it matters for your business. Work through the four lessons at your own pace to build practical skills.";

  const learn = imageOnly
    ? "You will learn what Relivon Rapid 650 is, its packs and flavours, how to merchandise it in store, and how it compares on price."
    : isRewind
      ? "These lessons revisit the topics from your training so you can refresh your understanding."
      : onboard
        ? "You will meet your buddy and the team, find out what a great week looks like in your role, get to know the people around you, and plan your first 100 days."
        : "You will learn how to manage our products, how to manage our stocks, how to run our promotions, and how to build strong relationships with store teams.";

  // Image-only courses (LevelUp Sprint) and LevelUp Onboard have no intro video
  // and no pre-course assessment: the intro leads straight to the lessons.
  const nextHref =
    imageOnly
      ? `/courses/${courseId}/lessons`
      : onboard
      ? firstLessonId
        ? `/courses/${courseId}/lessons/${firstLessonId}`
        : `/courses/${courseId}/lessons`
      : `/courses/${courseId}/video-intro`;

  return (
    <section className="card welcome-card has-art"
              style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}>
      <span className="course-tile-path">{badge}</span>
      <h1 className="welcome-title">Welcome to {courseName}</h1>
      <p className="lede">{lede}</p>
      <p className="you-will-learn">{learn}</p>

      {!onboard && (
        <ol className="lesson-list">
          {lessonRows.map((lesson, index) => (
            <li
              className={lesson.inactive ? "lesson-row is-locked has-art" : "lesson-row has-art"}
              key={`${index}-${lesson.name}`}
            >
              <span className="lesson-index" aria-hidden="true">
                {index + 1}
              </span>
              <span className="lesson-body">
                <span className="lesson-name">{lesson.name}</span>
                {lesson.inactive ? null : (
                  <span className="lesson-meta">Not started</span>
                )}
              </span>
              <span className="lesson-status is-pending">
                {lesson.inactive ? "Coming soon" : "Not started"}
              </span>
            </li>
          ))}
        </ol>
      )}

      <Link className="btn-gradient" href={nextHref}>
        {isRewind ? "Continue to lessons" : "I am ready to begin"}
        <ArrowInlineIcon size={18} />
      </Link>
    </section>
  );
}
