import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { loadAssessmentQuestions } from "../../../../lib/services/assessments.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { PostCourseAssessment } from "../../../../components/learner/PostCourseAssessment.tsx";

/**
 * Post-course assessment screen, spec section 7.
 *
 * Same five questions as the pre-course baseline, option order shuffled.
 * The summary compares baseline and post scores.
 */
export default async function PostAssessmentPage({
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

  // A learner who is not on this course gets the full page, never a peek at
  // another programme.
  if (!course) notFound();

  const questions = await loadAssessmentQuestions(id);

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <PostCourseAssessment courseId={id} questions={questions} />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
