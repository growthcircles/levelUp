import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../../../../lib/auth/session.ts";
import { loadLessonProgress, loadLessonTopics } from "../../../../../lib/services/learner-lessons.ts";
import { listLearnerCourses } from "../../../../../lib/services/learner-courses.ts";
import { serveBurst } from "../../../../../lib/services/lesson.ts";
import type { ServedQuestion } from "../../../../../lib/services/lesson.ts";
import { SupabaseLessonRepository } from "../../../../../lib/services/supabase-lesson-repo.ts";
import type { SessionQuestion } from "../../../../../lib/domain/lesson-session.ts";
import { learnerHeaderProps } from "../../../../../lib/auth/header-props.ts";
import { topicVideoFor } from "../../../../../lib/content/topic-videos.ts";
import { AppHeader } from "../../../../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../../../../components/learner/BottomNav.tsx";
import { LessonIntro } from "../../../../../components/learner/LessonIntro.tsx";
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
  // lesson by a stale back-navigation or a typed URL.
  if (mode === "forward" && !course.started) {
    redirect(`/courses/${id}/welcome`);
  }

  const progress = await loadLessonProgress(learner.learnerId, id);
  if (!progress) notFound();

  const lesson = progress.lessons.find((l) => l.id === lessonId);
  if (!lesson) notFound();

  // The ordinal of this lesson within the course (1-based), for the header.
  const lessonIndex = progress.lessons.findIndex((l) => l.id === lessonId);
  const lessonNumber = lessonIndex >= 0 ? lessonIndex + 1 : 1;

  // The lesson's topics, so the intro card can list them like the course
  // intro lists its lessons (owner review, Dec 2026).
  const topics = await loadLessonTopics(learner.learnerId, lesson.id);

  // The first topic to land on after continuing from the lesson intro.
  const firstTopicId = topics[0]?.id ?? null;
  const topicVideo = topicVideoFor(topics[0]?.name);

  const repo = new SupabaseLessonRepository();
  const result = await serveBurst(repo, learner.learnerId, {
    today: localDateIn(learner.timezone),
    programmeId: id,
  });

  if (result.kind !== "served") {
    // After the day's questions the TRY is the next required step: the next
    // topic stays locked until it is done (owner review, Dec 2026). Once the
    // TRY is in, the day is truly done and the final copy applies.
    const tryPending =
      result.kind === "already_completed" &&
      topics.some((t) => t.questionsDone && t.tryRequired && !t.tryDone);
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
              <Link className="btn-gradient" href={`/courses/${id}/try`}>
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
