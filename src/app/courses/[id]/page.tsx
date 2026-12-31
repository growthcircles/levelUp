import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { currentLearner, localDateIn } from "../../../lib/auth/session.ts";
import { gatesEnforced } from "../../../lib/config/instance.ts";
import { loadLearnerHome } from "../../../lib/services/learner-home.ts";
import { listLearnerCourses } from "../../../lib/services/learner-courses.ts";
import { hasShowSubmission, hasTrySubmission, loadActivities } from "../../../lib/services/activities.ts";
import { loadLessonProgress } from "../../../lib/services/learner-lessons.ts";
import { isSprintCourse } from "../../../lib/content/sprint-course.ts";
import { isOnboardCourse, weekContentFor } from "../../../lib/content/onboard-course.ts";
import { USE_CASE_ART } from "../../../lib/content/usecase-catalogue.ts";
import { loadWeeklyCheckIn } from "../../../lib/services/reflections.ts";
import { learnerHeaderProps } from "../../../lib/auth/header-props.ts";
import { AppHeader } from "../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../components/learner/BottomNav.tsx";
import { TodayView } from "../../../components/learner/TodayView.tsx";
import { WeeklyCheckIn } from "../../../components/learner/WeeklyCheckIn.tsx";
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

  // LevelUp Sprint is image-only: the day's work is a topic screen (picture +
  // explanation) followed by the questions, so Begin goes to the lesson page
  // instead of straight to the DailyChallenge runner, and no video shows.
  const imageOnly = isSprintCourse(home.programmeName ?? undefined);
  // LevelUp Onboard: the journey is weekly lessons (WATCH → LEARN → TRY →
  // check-in), so Begin opens the current week's lesson and the hub carries
  // the weekly check-in card.
  const onboard = isOnboardCourse(home.programmeName ?? undefined);
  const progress =
    imageOnly || onboard ? await loadLessonProgress(learner.learnerId, id) : null;
  const activeLessons = progress?.lessons.filter((l) => !l.inactive) ?? [];
  const currentLesson =
    activeLessons.find((l) => !l.completed) ?? activeLessons[0] ?? null;
  let beginHref: string | undefined;
  if ((imageOnly || onboard) && currentLesson) {
    beginHref = `/courses/${id}/lessons/${currentLesson.id}`;
  }
  const weekContent = onboard ? weekContentFor(currentLesson?.name) : null;
  const weeklyCheckIn =
    onboard && currentLesson
      ? await loadWeeklyCheckIn(learner.learnerId, id, today)
      : null;

  // TRY and SHOW are steps on the path, not optional side quests (owner
  // review, Dec 2026): each SHOW is locked until the TRY of the same week
  // (subtopic) is done. Every activity card is tracked by its own id.
  const tryDoneById = new Map<string, boolean>();
  const showDoneById = new Map<string, boolean>();
  const tryDoneBySubtopic = new Map<string, boolean>();
  for (const activity of activities) {
    if (activity.kind === "try") {
      const done = await hasTrySubmission(learner.learnerId, activity.id);
      tryDoneById.set(activity.id, done);
      if (activity.subtopicId) tryDoneBySubtopic.set(activity.subtopicId, done);
    } else {
      showDoneById.set(
        activity.id,
        await hasShowSubmission(learner.learnerId, activity.id),
      );
    }
  }

  // Landing-card hue for the hub's cards: Onboard and Sprint use their own
  // badge hue; ordinary courses use their mode's (Forward 6 / Rewind 183).
  const { hue } = USE_CASE_ART[
    onboard
      ? "LevelUp Onboard"
      : imageOnly
        ? "LevelUp Sprint"
        : course.mode === "rewind"
          ? "LevelUp Rewind"
          : "LevelUp Forward"
  ];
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

        <TodayView
          home={home}
          courseId={id}
          now={new Date()}
          beginHref={beginHref}
          imageOnly={imageOnly}
          onboard={onboard}
          mode={course.mode}
        />

        {activities.map((activity) => {
          const isTry = activity.kind === "try";
          // The end-of-journey SHOW on an onboarding course is its capstone.
          const isCapstone =
            !isTry && activity.title.toLowerCase().startsWith("capstone");
          const done = isTry
            ? (tryDoneById.get(activity.id) ?? false)
            : (showDoneById.get(activity.id) ?? false);
          const pairedTryDone = activity.subtopicId
            ? (tryDoneBySubtopic.get(activity.subtopicId) ?? true)
            : true;
          const locked = gatesEnforced() && !isTry && !pairedTryDone;
          return (
            <section
              key={activity.id}
              className="card welcome-card has-art"
              style={
                {
                  padding: "14px 18px",
                  marginTop: 14,
                  "--tile-hue": String(hue),
                } as unknown as CSSProperties
              }
            >
              <p className="eyebrow">
                {isTry ? "TRY" : isCapstone ? "CAPSTONE" : "SHOW"} ·{" "}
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
                  href={`/courses/${id}/${activity.kind}?activity=${activity.id}`}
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

        {onboard && currentLesson && weekContent ? (
          <WeeklyCheckIn
            courseId={id}
            weekLabel={currentLesson.name}
            survey={weekContent.survey}
            savedBody={weeklyCheckIn?.body ?? ""}
          />
        ) : null}

        {!imageOnly && !onboard && course.mode !== "rewind" ? (
          <section
            className="card welcome-card has-art"
            style={
              {
                padding: "14px 18px",
                marginTop: 14,
                "--tile-hue": String(hue),
              } as unknown as CSSProperties
            }
          >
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
        ) : null}
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}