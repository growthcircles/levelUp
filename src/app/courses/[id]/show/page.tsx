import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { hasShowSubmission, loadActivities } from "../../../../lib/services/activities.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { ShowActivity } from "../../../../components/learner/ShowActivity.tsx";

/** SHOW activity screen, spec section 6. */
export default async function ShowPage({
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

  const activities = await loadActivities(id);
  const activity = activities.find((a) => a.kind === "show") ?? null;
  const alreadySubmitted = activity
    ? await hasShowSubmission(learner.learnerId, activity.id)
    : false;

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <ShowActivity courseId={id} activity={activity} alreadySubmitted={alreadySubmitted} />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
