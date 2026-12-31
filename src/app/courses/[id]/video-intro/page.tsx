import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { isSprintCourse } from "../../../../lib/content/sprint-course.ts";
import { isOnboardCourse } from "../../../../lib/content/onboard-course.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { VideoIntro } from "./VideoIntro.tsx";

/**
 * The video introduction page for one course.
 *
 * Shows the course intro video with a warning about audio, and a button to
 * begin the pre-course assessment that is enabled only after the video finishes.
 */
export default async function CourseVideoIntroPage({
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

  // Image-only courses (LevelUp Sprint) have no intro video. LevelUp Onboard
  // has no intro video either, but it is a step-by-step journey and is
  // routed through the welcome screen. LevelUp Rewind has no WATCH step at
  // all — questions, TRY and SHOW only.
  if (isSprintCourse(course.programmeName)) {
    redirect(`/courses/${id}/lessons`);
  }
  if (isOnboardCourse(course.programmeName)) {
    redirect(`/courses/${id}/welcome`);
  }
  if (course.mode === "rewind") {
    redirect(`/courses/${id}/lessons`);
  }

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <VideoIntro
          courseId={id}
          courseName={course.programmeName}
          mode={course.mode}
        />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
