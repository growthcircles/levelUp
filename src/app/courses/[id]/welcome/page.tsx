import { notFound, redirect } from "next/navigation";


import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { CourseWelcome } from "../../../../components/learner/CourseWelcome.tsx";

/**
 * The welcome screen for one course.
 *
 * Reached from a course card on the home picker. It shows the course intro copy
 * and leads into the intro video before any question.
 */
export default async function CourseWelcomePage({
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

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <CourseWelcome
          courseId={id}
          courseName={course.programmeName}
          started={course.started}
          mode={course.mode}
        />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
