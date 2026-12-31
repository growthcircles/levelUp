import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { listLearnerCourses } from "../../lib/services/learner-courses.ts";
import { courseIntro } from "../../lib/content/course-intros.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { DailyChallengeScreen } from "../../components/learner/DailyChallengeScreen.tsx";

/**
 * DailyChallenge entry.
 *
 * A server component so the header and bottom navigation can read the session.
 * The DailyChallenge itself takes over the screen once questions begin, which is why the
 * runner renders its own progress header instead.
 *
 * When the learner came from a course they have not started, the course name and
 * overview are passed to the DailyChallenge screen, which presents the introduction
 * before the first question.
 */
export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; start?: string }>;
}) {
  const { course, start } = await searchParams;
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const courses = await listLearnerCourses(
    learner.learnerId,
    localDateIn(learner.timezone),
  );

  // The course the learner is entering, when the link named one. If it is not
  // started yet, DailyChallengeScreen leads with the introduction — unless the
  // learner came from the lesson landing page (?start=1), which already presented
  // the introduction and asked for the questions straight away. Rewind courses
  // have no WATCH step, so they never get the video introduction.
  const selected = courses?.courses.find((c) => c.programmeId === course);
  const showIntro = start !== "1";
  const intro =
    selected && !selected.started && showIntro && selected.mode !== "rewind"
      ? {
          courseName: selected.programmeName,
          courseDescription: courseIntro(selected.programmeName, selected.description),
        }
      : undefined;
  const missionDue = Boolean(selected?.openMission);

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <DailyChallengeScreen intro={intro} courseId={course} missionDue={missionDue} />
      <BottomNav current="home" courseId={course} />
    </>
  );
}
