import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../lib/auth/session.ts";
import { loadLearnerHome } from "../../../lib/services/learner-home.ts";
import { listLearnerCourses } from "../../../lib/services/learner-courses.ts";
import { hasShowSubmission, hasTrySubmission, loadActivities } from "../../../lib/services/activities.ts";
import { learnerHeaderProps } from "../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../components/learner/BottomNav.tsx";
import { TodayView } from "../../../components/learner/TodayView.tsx";
import { ArrowLeftInlineIcon, PinIcon } from "../../../components/ui/Icons.tsx";

/**
 * One course's hub page.
 *
 * Reached from a card on the home screen course picker. Before the learner's
 * first Daily Challenge it shows the welcome overview; once started it shows the day
 * view (day bar, Daily Challenge, mission, route). "All courses" returns to the picker.
 */
export default async function CoursePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);
  const home = await loadLearnerHome(learner.learnerId, today, undefined, id);

  // A learner who taps a course they are not on gets the full page, not a deep
  // link into another programme, and never a peek at someone else's data.
  if (!home || home.programmeId !== id) {
    notFound();
  }

  // A course the learner has not started opens on the welcome screen, which
  // leads with the course introduction clip before the first Daily Challenge.
  //
  // "Started" means the learner has answered anything in this programme. That is
  // deliberately not `stages.seen`: the very first DailyChallenge is the baseline,
  // which records attempts but writes no scheduling state, so `seen` stays zero
  // and a learner who had answered several questions was sent back through the
  // whole welcome and pre-course flow on every visit.
  const courses = await listLearnerCourses(learner.learnerId, today);
  const course = courses?.courses.find((c) => c.programmeId === id);
  
  // Rewind courses skip welcome and video intro entirely — go straight to lessons.
  if (!course?.started) {
    if (course?.mode === "rewind") {
      redirect(`/courses/${id}/lessons`);
    }
    redirect(`/courses/${id}/welcome`);
  }

  const activities = await loadActivities(id);

  // The TRY and the SHOW are steps on the path, not optional side quests
  // (owner review, Dec 2026): the SHOW stays locked until the TRY is done.
  const tryActivity = activities.find((a) => a.kind === "try");
  const showActivity = activities.find((a) => a.kind === "show");
  const tryDone = tryActivity
    ? await hasTrySubmission(learner.learnerId, tryActivity.id)
    : false;
  const showDone = showActivity
    ? await hasShowSubmission(learner.learnerId, showActivity.id)
    : false;
  const place = [home.storeName].filter(Boolean).join(" • ");

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <Link className="course-back" href="/home">
          <ArrowLeftInlineIcon size={15} /> Back to courses
        </Link>

        {place ? (
          <p className="location-line">
            <PinIcon size={17} /> {place}
          </p>
        ) : null}

        <h1 style={{ fontSize: 30, lineHeight: 1.18, marginBottom: 20 }}>
          {home.firstName}
        </h1>

        <TodayView home={home} courseId={id} now={new Date()} />

        {activities.map((activity) => {
          const isTry = activity.kind === "try";
          const done = isTry ? tryDone : showDone;
          const locked = !isTry && !tryDone;
          return (
            <section
              key={activity.id}
              className="card card-flat"
              style={{ padding: "14px 18px", marginTop: 14 }}
            >
              <p className="eyebrow">
                {isTry ? "TRY" : "SHOW"} ·{" "}
                {locked ? "LOCKED" : done ? "COMPLETED" : "REQUIRED"}
              </p>
              <h2 style={{ fontSize: "var(--text-base)", marginBottom: 6 }}>
                {activity.title}
              </h2>
              <p className="muted" style={{ marginBottom: 10 }}>
                {activity.instructions}
              </p>
              {locked ? (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Complete the TRY first to unlock the SHOW.
                </p>
              ) : (
                <Link
                  className="btn btn-secondary"
                  href={`/courses/${id}/${activity.kind}`}
                >
                  {done
                    ? isTry
                      ? "View the TRY"
                      : "View the SHOW"
                    : isTry
                      ? "Start the TRY"
                      : "Start the SHOW"}
                </Link>
              )}
            </section>
          );
        })}

        <section className="card card-flat" style={{ padding: "14px 18px", marginTop: 14 }}>
          <h2 style={{ fontSize: "var(--text-base)", marginBottom: 6 }}>
            Post-course assessment
          </h2>
          <p className="muted" style={{ marginBottom: 10 }}>
            Five quick questions to see what you remember after the lesson.
          </p>
          <Link className="btn btn-secondary" href={`/courses/${id}/post-assessment`}>
            Start the post-course assessment
          </Link>
        </section>
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}