import Link from "next/link";
import type { LessonSummary } from "../../lib/services/learner-lessons.ts";
import { TickIcon } from "../ui/Icons.tsx";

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
}: {
  courseId: string;
  courseName: string;
  lessons: LessonSummary[];
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: "forward" | "rewind";
}) {
  const isRewind = mode === "rewind";

  return (
    <section className="card welcome-card">
      <h1 className="welcome-title">{courseName}</h1>
      {/* Intro paragraph for the course itself */}
      <p className="lede">
        {isRewind
          ? "You've attended the training for this course. These lessons revisit each topic so you can refresh it."
          : `Four lessons, one per week. Open the first lesson to begin.`}
      </p>

      {lessons.length > 0 ? (
        <ol className="lesson-list">
          {lessons.map((lesson, index) => {
            // In forward mode only the first topic is enabled; the remaining
            // topics are greyed out until they are unlocked. In rewind mode
            // every topic is reachable, because the learner is revisiting
            // material they have already covered in training.
            const unlocked = isRewind || index === 0;
            const cls = lesson.completed
              ? "lesson-row is-done"
              : lesson.active
                ? "lesson-row is-current"
                : "lesson-row";
            const status = lesson.completed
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
                  <span className="lesson-meta">{progressPct}%</span>
                </span>
                <span
                  className={
                    lesson.completed || lesson.active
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


