import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { hasTrySubmission, loadActivities, activityLessonId } from "../../../../lib/services/activities.ts";
import { courseUseCaseBadge } from "../../../../lib/content/course-badge.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { TryActivity } from "../../../../components/learner/TryActivity.tsx";

/** TRY activity screen, spec section 5. */
export default async function TryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ activity?: string }>;
}) {
  const { id } = await params;
  const { activity: activityParam } = await searchParams;
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const courses = await listLearnerCourses(
    learner.learnerId,
    localDateIn(learner.timezone),
  );
  const course = courses?.courses.find((c) => c.programmeId === id);
  if (!course) notFound();

  const activities = await loadActivities(id);
  const tryActivities = activities.filter((a) => a.kind === "try");
  const activity =
    tryActivities.find((a) => a.id === activityParam) ?? tryActivities[0] ?? null;
  const alreadySubmitted = activity
    ? await hasTrySubmission(learner.learnerId, activity.id)
    : false;

  const lessonId = activity ? await activityLessonId(activity.id) : null;

  // The course's use case drives the landing-card colour: Onboard is blue,
  // Sprint purple, Rewind teal, Forward red.
  const badge = courseUseCaseBadge(course);

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <TryActivity
          courseId={id}
          activity={activity}
          alreadySubmitted={alreadySubmitted}
          mode={course.mode}
          badge={badge}
          lessonId={lessonId}
        />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
