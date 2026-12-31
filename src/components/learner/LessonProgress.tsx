import Link from "next/link";
import type { CSSProperties } from "react";
import type { LessonSummary } from "../../lib/services/learner-lessons.ts";
import { TickIcon } from "../ui/Icons.tsx";
import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";

/**
 * The lesson overview page: one list of the course's topics (lessons) with
 * progress. Reached after the pre-course assessment for the course.
 *
 * The intro video for each lesson lives on the lesson detail page
 * (/courses/[id]/lessons/[lessonId]), which shows the video first and then
 * the questions.
 *
 * A server component: it reads the props and renders, carrying no client state.
 */
export function LessonProgress({
  courseId,
  courseName,
  lessons,
  mode,
  intro,
  unlockAll = false,
}: {
  courseId: string;
  courseName: string;
  lessons: LessonSummary[];
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: "forward" | "rewind";
  /** Overrides the course intro line (LevelUp Onboard speaks of weeks, not lessons). */
  intro?: string;
  /** Demo instance: no sequential lock — every lesson row is open. */
  unlockAll?: boolean;
}) {
  const isRewind = mode === "rewind";
  const badge = isRewind ? "LevelUp Rewind" : "LevelUp Forward";
  const { hue } = USE_CASE_ART[badge];

  return (
    <section
      className="card welcome-card has-art"
      style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
    >
      <h1 className="welcome-title">{courseName}</h1>
      {/* Intro paragraph for the course itself */}
      <p className="lede">
        {intro ??
          (isRewind
            ? "You've attended the training for this course. These lessons revisit each topic so you can refresh it."
            : `Four lessons, one per week. Open the first lesson to begin.`)}
      </p>

      {lessons.length > 0 ? (
        <ol className="lesson-list">
          {lessons.map((lesson, index) => {
            // A lesson with no content yet is kept inactive: greyed out,
            // labelled "Coming soon" and never opened — in either instance.
            const inactive = Boolean(lesson.inactive);
            // In forward mode only the first active topic is enabled; the
            // remaining topics are greyed out until they are unlocked. In
            // rewind mode every active topic is reachable, because the learner
            // is revisiting material they have already covered in training.
            // The demo instance lifts the lock entirely (production enforces it).
            const unlocked = !inactive && (unlockAll || isRewind || index === 0);
            const cls = inactive
              ? "lesson-row has-art"
              : lesson.completed
                ? "lesson-row is-done has-art"
                : lesson.active
                  ? "lesson-row is-current has-art"
                  : "lesson-row has-art";
            const status = inactive
              ? "Coming soon"
              : lesson.completed
                ? "Completed"
                : lesson.active
                  ? "Started"
                  : "Not started";
            const progressPct =
              lesson.total > 0 ? Math.round((lesson.answered / lesson.total) * 100) : 0;
            const lessonHref = `/courses/${courseId}/lessons/${lesson.id}`;
            const row = (
              <>
                <span className="lesson-index" aria-hidden="true">
                  {lesson.completed ? <TickIcon size={17} /> : index + 1}
                </span>
                <span className="lesson-body">
                  <span className="lesson-name">{lesson.name}</span>
                  {inactive ? null : (
                    <span className="lesson-meta">{progressPct}%</span>
                  )}
                </span>
                <span
                  className={
                    !inactive && (lesson.completed || lesson.active)
                      ? "lesson-status"
                      : "lesson-status is-pending"
                  }
                >
                  {status}
                </span>
              </>
            );
            return (
              <li key={lesson.id} className={unlocked ? cls : `${cls} is-locked`}>
                {unlocked ? (
                  <Link href={lessonHref} className="lesson-link" aria-label={`Open ${lesson.name}`}>
                    {row}
                  </Link>
                ) : (
                  <div className="lesson-link">{row}</div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="muted" style={{ marginBottom: 16 }}>
          This course has no topics yet.
        </p>
      )}
    </section>
  );
}


