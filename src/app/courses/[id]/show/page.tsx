import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { currentLearner, localDateIn } from "../../../../lib/auth/session.ts";
import { gatesEnforced } from "../../../../lib/config/instance.ts";
import { USE_CASE_ART } from "../../../../lib/content/usecase-catalogue.ts";
import { courseUseCaseBadge } from "../../../../lib/content/course-badge.ts";
import { listLearnerCourses } from "../../../../lib/services/learner-courses.ts";
import { hasShowSubmission, hasTrySubmission, loadActivities } from "../../../../lib/services/activities.ts";
import { learnerHeaderProps } from "../../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../components/learner/BottomNav.tsx";
import { ShowActivity } from "../../../../components/learner/ShowActivity.tsx";

/** SHOW activity screen, spec section 6. */
export default async function ShowPage({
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
  const showActivities = activities.filter((a) => a.kind === "show");
  const activity =
    showActivities.find((a) => a.id === activityParam) ?? showActivities[0] ?? null;
  const alreadySubmitted = activity
    ? await hasShowSubmission(learner.learnerId, activity.id)
    : false;

  // The SHOW follows its week's TRY on the path (owner review, Dec 2026): a
  // learner who has not done that TRY yet is sent there first.
  const tryActivity =
    activities.find(
      (a) =>
        a.kind === "try" &&
        Boolean(activity?.subtopicId) &&
        a.subtopicId === activity?.subtopicId,
    ) ?? activities.find((a) => a.kind === "try");
  const tryDone = tryActivity
    ? await hasTrySubmission(learner.learnerId, tryActivity.id)
    : true;
  // Production enforces the TRY-before-SHOW gate; the demo instance is
  // gate-free and opens the SHOW directly.
  const locked = gatesEnforced() && !tryDone;
  // The course's use case drives the landing-card colour: Onboard is blue,
  // Sprint purple, Rewind teal, Forward red.
  const badge = courseUseCaseBadge(course);
  const { hue } = USE_CASE_ART[badge];

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        {locked ? (
          <section
            className="card welcome-card has-art"
            style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
          >
            <p className="eyebrow">SHOW</p>
            <h1 className="welcome-title">Do the TRY first</h1>
            <p className="muted">The SHOW unlocks once the TRY is completed.</p>
            <Link className="btn-gradient" href={`/courses/${id}/try`}>
              Go to the TRY
            </Link>
          </section>
        ) : (
          <ShowActivity
            courseId={id}
            activity={activity}
            alreadySubmitted={alreadySubmitted}
            mode={course.mode}
            badge={badge}
          />
        )}
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}
