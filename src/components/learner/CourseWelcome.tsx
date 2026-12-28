import Link from "next/link";

import { ArrowInlineIcon } from "../ui/Icons.tsx";

/**
 * The course welcome screen (new design).
 *
 * Shows the course intro copy with lesson preview and a CTA to watch
 * the intro video before the pre-course assessment.
 *
 * A server component: no interactive state, no JavaScript in learner bundle.
 */
export function CourseWelcome({
  courseId,
  courseName,
  started,
  mode,
}: {
  courseId: string;
  courseName: string;
  /** True once the learner has answered anything. */
  started: boolean;
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: "forward" | "rewind";
}) {
  const isRewind = mode === "rewind";
  return (
    <section className="card welcome-card">
      <h1 className="welcome-title">Welcome to {courseName}</h1>
      <p className="lede">
        {isRewind
          ? "You've attended the training for this course. We're using this course to reinforce what you already know, and to refresh the material."
          : "This course teaches the fundamentals of merchandising and why it matters for your business. Work through the four lessons at your own pace to build practical skills."}
      </p>
      <p className="you-will-learn">
        {isRewind
          ? "These lessons revisit the topics from your training so you can refresh your understanding."
          : "You will learn how to manage our shelves, how to manage our stocks, how to run our promotions, and how to build strong relationships with store teams."}
      </p>

      <ol className="lesson-list">
        <li className="lesson-row">
          <span className="lesson-index" aria-hidden="true">1</span>
          <span className="lesson-body">
            <span className="lesson-name">Managing Our Shelves</span>
            <span className="lesson-meta">Not started</span>
          </span>
          <span className="lesson-status is-pending">Not started</span>
        </li>
        <li className="lesson-row">
          <span className="lesson-index" aria-hidden="true">2</span>
          <span className="lesson-body">
            <span className="lesson-name">Managing Our Stocks</span>
            <span className="lesson-meta">Not started</span>
          </span>
          <span className="lesson-status is-pending">Not started</span>
        </li>
        <li className="lesson-row">
          <span className="lesson-index" aria-hidden="true">3</span>
          <span className="lesson-body">
            <span className="lesson-name">Managing Promotions</span>
            <span className="lesson-meta">Not started</span>
          </span>
          <span className="lesson-status is-pending">Not started</span>
        </li>
        <li className="lesson-row">
          <span className="lesson-index" aria-hidden="true">4</span>
          <span className="lesson-body">
            <span className="lesson-name">Managing Relationships</span>
            <span className="lesson-meta">Not started</span>
          </span>
          <span className="lesson-status is-pending">Not started</span>
        </li>
      </ol>

      <Link className="btn-gradient" href={`/courses/${courseId}/video-intro`}>
        {isRewind ? "Continue to lessons" : "Watch intro video for this course"}
        <ArrowInlineIcon size={18} />
      </Link>
    </section>
  );
}
