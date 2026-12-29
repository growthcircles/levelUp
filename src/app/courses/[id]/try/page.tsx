import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { hasTrySubmission, loadActivities } from "../../../../lib/services/activities.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { TryActivity } from "../../../../components/learner/TryActivity.tsx";

/** TRY activity screen, spec section 5. */
export default async function TryPage({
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
  const activity = activities.find((a) => a.kind === "try") ?? null;
  const alreadySubmitted = activity
    ? await hasTrySubmission(learner.learnerId, activity.id)
    : false;

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <TryActivity courseId={id} activity={activity} alreadySubmitted={alreadySubmitted} />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
