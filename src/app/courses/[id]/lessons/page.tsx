import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { gatesEnforced, isDemoInstance } from "../../../../lib/config/instance.ts";
import { loadLessonProgress } from "../../../../lib/services/learner-lessons.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { isSprintCourse } from "../../../../lib/content/sprint-course.ts";
import { isOnboardCourse } from "../../../../lib/content/onboard-course.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { LessonProgress } from "../../../../components/learner/LessonProgress.tsx";
import { ArrowLeftInlineIcon } from "../../../../components/ui/Icons.tsx";

/**
 * The lesson overview for one course.
 *
 * Reached after the pre-course assessment and at the start of each lesson. It
 * shows the four lessons of the course, highlights the current one, and marks
 * the finished ones, so the learner sees where they are before starting.
 */
export default async function CourseLessonsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const courses = await listLearnerCourses(
    learner.learnerId,
    localDateIn(learner.timezone),
  );
  const course = courses?.courses.find((c) => c.programmeId === id);
  if (!course) notFound();

  // Onboard is a step-by-step journey — skip the lessons list entirely.
  if (isOnboardCourse(course.programmeName)) {
    redirect(`/courses/${id}/welcome`);
  }

  // Sequence enforcement (owner review, Dec 2026): a Forward learner who has
  // not started cannot reach the lessons list — not by URL, not by back
  // navigation into a cached page. They belong on the course intro, which
  // leads through the video and the pre-course assessment first. Rewind
  // learners revisit material and go straight to lessons, as before. The demo
  // instance is gate-free: the lessons list opens directly.
  if (
    gatesEnforced() &&
    course.mode === "forward" &&
    !course.started &&
    !isSprintCourse(course.programmeName) &&
    !isOnboardCourse(course.programmeName)
  ) {
    redirect(`/courses/${id}/welcome`);
  }

  const progress = await loadLessonProgress(learner.learnerId, id);
  if (!progress) notFound();

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <Link className="course-back" href="/home">
          <ArrowLeftInlineIcon size={15} /> Back to courses
        </Link>
        <LessonProgress
          courseId={id}
          courseName={progress.courseName}
          lessons={progress.lessons}
          mode={course.mode}
          unlockAll={isDemoInstance()}
        />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
