import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { loadLessonProgress } from "../../../../lib/services/learner-lessons.ts";
import { loadAssessmentQuestions } from "../../../../lib/services/assessments.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { PreCourseAssessment } from "../../../../components/learner/PreCourseAssessment.tsx";

/**
 * Pre-course assessment screen: one question at a time, with an answer option
 * and a confidence picker. After the last question the learner has unlocked the
 * first lesson.
 */
export default async function PreCoursePage({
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

  // A learner who is not on this course gets nothing, never a peek at another
  // programme.
  if (!course) notFound();

  const progress = await loadLessonProgress(learner.learnerId, id);
  const firstLessonId = progress?.lessons?.[0]?.id ?? null;
  const questions = await loadAssessmentQuestions(id);

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <PreCourseAssessment
          courseId={id}
          mode={course.mode}
          firstLessonId={firstLessonId}
          questions={questions}
        />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
