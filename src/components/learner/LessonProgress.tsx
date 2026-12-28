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
  // The first element is the current lesson/topic; track it separately.
  const currentLesson = lessons.find((l) => l.active);

  return (
    <section className="card welcome-card">
      <h1 className="lesson-title">{currentLesson?.name ?? courseName}</h1>
      {/* Intro paragraph for the selected lesson itself */}
      <p className="lesson-body">
        {isRewind
          ? "You're reinforcing these topics from your training. These lessons revisit each topic."
          : `Welcome to ${currentLesson?.name ?? courseName}. This lesson covers ${lessons.length} topics.`}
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


