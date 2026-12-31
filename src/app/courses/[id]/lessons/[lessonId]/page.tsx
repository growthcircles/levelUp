import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../../lib/auth/session.ts";
import { isDemoInstance } from "../../../../../lib/config/instance.ts";
import { loadLessonProgress, loadLessonTopics } from "../../../../../lib/services/learner-lessons.ts";
import { listLearnerCourses } from "../../../../../lib/services/learner-courses.ts";
import { clearTodaysChallengeForDemo } from "../../../../../lib/services/demo-gates.ts";
import {
  hasShowSubmission,
  hasTrySubmission,
  loadActivities,
} from "../../../../../lib/services/activities.ts";
import { loadWeeklyCheckIn } from "../../../../../lib/services/reflections.ts";
import { serveBurst } from "../../../../../lib/services/lesson.ts";
import type { ServedQuestion } from "../../../../../lib/services/lesson.ts";
import { SupabaseLessonRepository } from "../../../../../lib/services/supabase-lesson-repo.ts";
import type { SessionQuestion } from "../../../../../lib/domain/lesson-session.ts";
import { learnerHeaderProps } from "../../../../../lib/auth/header-props.ts";
import { topicVideoFor } from "../../../../../lib/content/topic-videos.ts";
import { isSprintCourse, topicImageFor } from "../../../../../lib/content/sprint-course.ts";
import { isOnboardCourse, weekContentFor } from "../../../../../lib/content/onboard-course.ts";
import { AppHeader } from "../../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../../components/learner/BottomNav.tsx";
import { LessonIntro } from "../../../../../components/learner/LessonIntro.tsx";
import { OnboardWeek } from "../../../../../components/learner/OnboardWeek.tsx";
import { ArrowLeftInlineIcon } from "../../../../../components/ui/Icons.tsx";

/**
 * The lesson detail page: one lesson's questions, worked through one at a time.
 *
 * Reached from a lesson row on the lesson overview (/courses/[id]/lessons).
 * Learners see the lesson name, progress, then answer each question in turn.
 *
 * The questions are served by the DailyChallenge service, so they belong to a
 * real burst and can be graded by the answer API.
 */
export default async function CourseLessonPage({
  params,
}: {
  params: Promise<{ id: string; lessonId: string }>;
}) {
  const { id, lessonId } = await params;
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const courses = await listLearnerCourses(
    learner.learnerId,
    localDateIn(learner.timezone),
  );
  const course = courses?.courses.find((c) => c.programmeId === id);
  if (!course) notFound();
  const mode = course.mode;

  // Same sequence gate as the lessons list: a Forward learner who has not
  // started belongs on the course intro, never dropped straight into a
  // lesson by a stale back-navigation or a typed URL. Production only — the
  // demo instance is gate-free and opens the lesson directly.
  if (
    !isDemoInstance() &&
    mode === "forward" &&
    !course.started &&
    !isSprintCourse(course.programmeName) &&
    !isOnboardCourse(course.programmeName)
  ) {
    redirect(`/courses/${id}/welcome`);
  }

  const progress = await loadLessonProgress(learner.learnerId, id);
  if (!progress) notFound();

  const lesson = progress.lessons.find((l) => l.id === lessonId);
  if (!lesson) notFound();

  // Only built-out lessons open. A lesson with no published questions is kept
  // inactive (Essentials of Merchandising builds only its first lesson): show
  // a coming-soon card and never serve a burst for it.
  if (lesson.inactive) {
    const isOnboard = isOnboardCourse(course.programmeName);
    const backHref = isOnboard ? `/courses/${id}/welcome` : `/courses/${id}/lessons`;
    return (
      <>
        <AppHeader {...learnerHeaderProps(learner, null)} />
        <main className="shell">
          <Link className="course-back" href={backHref}>
            <ArrowLeftInlineIcon size={15} /> {isOnboard ? "Back to welcome" : "Back to lessons"}
          </Link>
          <h1 className="lesson-title">{lesson.name}</h1>
          <section className="card">
            <p className="eyebrow">Coming soon</p>
            <h2>This lesson is coming soon</h2>
            <p className="muted">
              It is not part of this release yet. Go back to the lessons to
              continue with the ones that are open.
            </p>
            <Link className="btn-gradient" href={backHref}>
              {isOnboard ? "Back to welcome" : "Back to lessons"}
            </Link>
          </section>
        </main>
        <BottomNav current="home" courseId={id} />
      </>
    );
  }

  // The ordinal of this lesson within the course (1-based), for the header.
  const lessonIndex = progress.lessons.findIndex((l) => l.id === lessonId);
  const lessonNumber = lessonIndex >= 0 ? lessonIndex + 1 : 1;

  // LevelUp Onboard is not a quiz course: its "activities" are the weeks of a
  // welcome journey. The week page is a welcome note, a film, the week's task,
  // the check-in — and (week 4) the capstone. No DailyChallenge burst.
  if (isOnboardCourse(course.programmeName)) {
    const today = localDateIn(learner.timezone);
    const activeLessons = progress.lessons.filter((l) => !l.inactive);
    const weekIndex = activeLessons.findIndex((l) => l.id === lesson.id);
    const weekNumber = weekIndex >= 0 ? weekIndex + 1 : lessonNumber;
    const nextLesson = weekIndex >= 0 ? activeLessons[weekIndex + 1] ?? null : null;

    const topics = await loadLessonTopics(learner.learnerId, lesson.id);
    const subtopicIds = new Set(topics.map((t) => t.id));
    const activities = await loadActivities(id);
    const weekActivities = activities.filter(
      (a) => a.subtopicId !== null && subtopicIds.has(a.subtopicId),
    );
    const taskActivity = weekActivities.find((a) => a.kind === "try") ?? null;
    const capstoneActivity = weekActivities.find((a) => a.kind === "show") ?? null;
    const [taskDone, capstoneDone, checkIn] = await Promise.all([
      taskActivity
        ? hasTrySubmission(learner.learnerId, taskActivity.id)
        : Promise.resolve(false),
      capstoneActivity
        ? hasShowSubmission(learner.learnerId, capstoneActivity.id)
        : Promise.resolve(false),
      loadWeeklyCheckIn(learner.learnerId, id, today),
    ]);
    const content = weekContentFor(lesson.name) ?? {
      theme: "Welcome",
      paragraphs: [lesson.name],
      goodToKnow: [],
      scenarios: [],
      survey: {
        mood: {
          question: "How did this week feel?",
          options: ["Really well", "Getting there", "I could use some help"],
        },
        support: {
          question: "Do you have the support you need?",
          options: ["Yes", "Mostly", "Not yet"],
        },
        note: { question: "Anything you want to tell us?" },
      },
    };
    const video = topicVideoFor(topics[0]?.name);

    return (
      <>
        <AppHeader {...learnerHeaderProps(learner, null)} />
        <main className="shell">
          <OnboardWeek
            courseId={id}
            lessonName={lesson.name}
            weekNumber={weekNumber}
            weekCount={activeLessons.length}
            content={content}
            video={video}
            task={
              taskActivity
                ? {
                    id: taskActivity.id,
                    title: taskActivity.title,
                    instructions: taskActivity.instructions,
                  }
                : null
            }
            taskDone={taskDone}
            capstone={
              capstoneActivity
                ? {
                    id: capstoneActivity.id,
                    title: capstoneActivity.title,
                    instructions: capstoneActivity.instructions,
                  }
                : null
            }
            capstoneDone={capstoneDone}
            checkInBody={checkIn?.body ?? ""}
            nextWeek={nextLesson ? { id: nextLesson.id, name: nextLesson.name } : null}
          />
        </main>
        <BottomNav current="home" courseId={id} />
      </>
    );
  }

  const repo = new SupabaseLessonRepository();
  const today = localDateIn(learner.timezone);

  // The demo instance is gate-free: a completed challenge for today is cleared
  // before serving, so the lesson can be replayed freely. Production keeps the
  // once-a-day gate and falls through to the "that's it for today" card.
  if (isDemoInstance()) {
    await clearTodaysChallengeForDemo(learner.learnerId, today, id);
  }

  // The lesson's topics, so the intro card can list them like the course
  // intro lists its lessons (owner review, Dec 2026).
  const topics = await loadLessonTopics(learner.learnerId, lesson.id);

  // The first topic to land on after continuing from the lesson intro is the
  // first one not yet complete and not inactive — the next topic to start.
  // Once a topic's TRY is done it completes, unlocking the next topic.
  const firstTopicId =
    topics.find((t) => !t.completed && !t.inactive)?.id ?? topics[0]?.id ?? null;

  // Use the first topic (the one the learner will start) for the video/image.
  const firstTopic = topics.find((t) => t.id === firstTopicId) ?? topics[0];
  const topicVideo = topicVideoFor(firstTopic?.name);
  // Image-only lessons (LevelUp Sprint) show a picture instead of a video.
  const topicImage = topicImageFor(firstTopic?.name);
  const imageOnly = topics.some((t) => topicImageFor(t.name) !== null);

  // LevelUp Sprint serves its whole lesson in one burst, in topic order: the
  // runner shows each topic's picture and explanation before that topic's
  // questions, so no later-topic question is asked before its content.
  const questionOrder = imageOnly
    ? topics.flatMap((topic) => topic.questionIds)
    : undefined;
  const questionTopics: Record<string, string> = {};
  if (imageOnly) {
    for (const topic of topics) {
      for (const questionId of topic.questionIds) {
        questionTopics[questionId] = topic.name;
      }
    }
  }

  const result = await serveBurst(repo, learner.learnerId, {
    today,
    programmeId: id,
    questionOrder,
  });

  if (result.kind !== "served") {
    // After the day's questions the TRY is the next required step: the next
    // topic stays locked until it is done (owner review, Dec 2026). Once the
    // TRY is in, the day is truly done and the final copy applies.
    const tryPendingTopic =
      result.kind === "already_completed"
        ? topics.find((t) => t.questionsDone && t.tryRequired && !t.tryDone)
        : undefined;
    const tryPending = Boolean(tryPendingTopic);
    const tryHref = `/courses/${id}/try${
      tryPendingTopic?.tryActivityId ? `?activity=${tryPendingTopic.tryActivityId}` : ""
    }`;
    return (
      <>
        <AppHeader {...learnerHeaderProps(learner, null)} />
        <main className="shell">
          <Link className="course-back" href={`/courses/${id}/lessons`}>
            <ArrowLeftInlineIcon size={15} /> Back to lessons
          </Link>
          <h1 className="lesson-title">{lesson.name}</h1>
          <p className="muted">
            {result.kind === "already_completed"
              ? tryPending
                ? "That's it for today. Nice work! Complete the TRY to unlock the next topic."
                : "That's it for today. Nice work! Come back tomorrow for your next topic."
              : result.reason}
          </p>
          {tryPending ? (
            <p style={{ marginTop: 14 }}>
              <Link className="btn-gradient" href={tryHref}>
                Continue to the TRY
              </Link>
            </p>
          ) : null}
        </main>
        <BottomNav current="home" courseId={id} />
      </>
    );
  }

  const burst = result.DailyChallenge;
  const questions = burst.questions.map(servedToSessionQuestion);

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, null)} />
      <main className="shell">
        <Link className="course-back" href={`/courses/${id}/lessons`}>
          <ArrowLeftInlineIcon size={15} /> Back to lessons
        </Link>
        <LessonIntro
          courseId={id}
          lesson={lesson}
          lessonNumber={lessonNumber}
          firstTopicId={firstTopicId}
          questions={questions}
          DailyChallengeId={burst.DailyChallengeId}
          isBaseline={burst.isBaseline}
          answered={burst.answered}
          mode={mode}
          topics={topics}
          topicVideo={topicVideo}
          topicImage={topicImage}
          imageOnly={imageOnly}
          questionTopics={imageOnly ? questionTopics : undefined}
          unlockAll={isDemoInstance()}
        />
      </main>
      <BottomNav current="home" courseId={id} />
    </>
  );
}

/**
 * The DailyChallenge service serves ServedQuestion rows (no answers). Convert
 * them to the SessionQuestion shape the lesson runner renders.
 */
function servedToSessionQuestion(q: ServedQuestion): SessionQuestion {
  return {
    id: q.id,
    stem: q.stem,
    questionType: q.questionType,
    body: q.body,
    options: q.options ?? [],
    teachFirst: q.teachFirst,
    cardId: q.cardId,
    isProbe: q.isProbe,
    isRepeat: q.isRepeat ?? false,
  };
}
