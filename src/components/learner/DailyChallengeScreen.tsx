"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { DailyChallengeRunner } from "../../components/learner/DailyChallengeRunner.tsx";
import type { SessionQuestion } from "../../lib/domain/lesson-session.ts";
import type { Confidence } from "../../lib/domain/types.ts";
import { CourseVideo } from "./CourseVideo.tsx";
import {
  ArrowInlineIcon,
  ArrowLeftInlineIcon,
  BoltIcon,
  ClipboardCheckIcon,
  QuestionIcon,
} from "../ui/Icons.tsx";

type View =
  | { kind: "loading" }
  | {
      kind: "DailyChallenge";
      DailyChallengeId: string;
      isBaseline: boolean;
      questions: SessionQuestion[];
      /** Answers already recorded, so the runner resumes at the first unanswered question. */
      answered: Record<string, { correct: boolean; confidence: Confidence }>;
    }
  | { kind: "done"; nextAvailableOn: string; message: string }
  | { kind: "closed"; reason: string }
  | { kind: "empty"; reason: string }
  | { kind: "error"; message: string }
  | { kind: "signed_out" };

/**
 * Ask the server what today looks like. Pure: it performs no React state
 * updates, so the caller decides when and how to apply the result.
 */
async function resolveView(): Promise<View> {
  try {
    // The course hub links here with ?course=<programme>, so the DailyChallenge is served
    // from that programme only. Without it the merged behaviour stays.
    const course = new URLSearchParams(window.location.search).get("course");
    const url = course
      ? `/api/daily-challenge?course=${encodeURIComponent(course)}`
      : "/api/daily-challenge";
    const res = await fetch(url, { method: "POST" });
    if (res.status === 401) return { kind: "signed_out" };

    const data = (await res.json()) as Record<string, unknown>;

    if (data.status === "already_completed") {
      return {
        kind: "done",
        nextAvailableOn: String(data.nextAvailableOn ?? ""),
        message: String(data.message ?? "Today's DailyChallenge is done."),
      };
    }
    if (data.status === "no_access") {
      return { kind: "closed", reason: String(data.reason ?? "") };
    }
    if (data.status === "nothing_to_serve") {
      return { kind: "empty", reason: String(data.reason ?? "") };
    }
    if (typeof data.DailyChallengeId === "string" && Array.isArray(data.questions)) {
      return {
        kind: "DailyChallenge",
        DailyChallengeId: data.DailyChallengeId,
        isBaseline: Boolean(data.isBaseline),
        questions: data.questions as SessionQuestion[],
        answered:
          (data.answered as Record<string, { correct: boolean; confidence: Confidence }>) ??
          {},
      };
    }
    return { kind: "error", message: "Unexpected response." };
  } catch {
    return {
      kind: "error",
      message: "No connection. Check your signal and try again.",
    };
  }
}

/**
 * Learner home and DailyChallenge entry.
 *
 * The server decides everything: whether the window is open, whether today's
 * DailyChallenge exists, and what is in it. This screen only asks and renders, which is
 * why it can show every state without guessing (8.8).
 *
 * When the learner has not started a course yet, an introduction is shown
 * first: what the course is about and how the daily loop works, with one clear
 * action to begin. Only then is the DailyChallenge asked for, so nobody lands on a bare
 * question with no context.
 */
export function DailyChallengeScreen({
  intro,
  courseId,
  missionDue = false,
}: {
  intro?: { courseName: string; courseDescription: string };
  courseId?: string;
  /** True when this course has a mission due, so finishing goes straight there. */
  missionDue?: boolean;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [beginning, setBeginning] = useState(false);

  // Exit links stay inside the course the learner came from.
  const homeHref = courseId ? `/home?course=${courseId}` : "/home";

  // All hooks run unconditionally at the top. The effect fetches the DailyChallenge only
  // once the intro is done (either there was no intro, or Begin was tapped). The
  // guard matters: fetching during the intro would create today's DailyChallenge before
  // the learner chose to begin.
  useEffect(() => {
    if (intro && !beginning) return;
    let cancelled = false;
    void (async () => {
      const next = await resolveView();
      if (cancelled) return;
      if (next.kind === "signed_out") {
        router.push("/login");
        return;
      }
      setView(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [router, beginning, intro]);

  const retry = useCallback(() => {
    setView({ kind: "loading" });
    void (async () => {
      const next = await resolveView();
      if (next.kind === "signed_out") {
        router.push("/login");
        return;
      }
      setView(next);
    })();
  }, [router]);

  const begin = useCallback(() => {
    setBeginning(true);
    setView({ kind: "loading" });
  }, []);

  // A course that has never been started gets its introduction before any
  // question is fetched. The daily loop needs no explanation once the learner
  // has been through one DailyChallenge.
  if (intro && !beginning) {
    return (
      <main className="shell">
        <Link className="course-back" href="/home">
          <ArrowLeftInlineIcon size={15} /> All courses
        </Link>
        <p className="eyebrow">{intro.courseName}</p>
        <h1 style={{ fontSize: 28, lineHeight: 1.2, marginBottom: 12 }}>
          Welcome to {intro.courseName}
        </h1>
        <p className="lede" style={{ marginBottom: 18 }}>
          {intro.courseDescription || "A short daily check of what you know."}
        </p>

        <CourseVideo title={intro.courseName} />

        <ul className="welcome-list" style={{ marginBottom: 20 }}>
          <li>
            <span className="welcome-icon welcome-icon-DailyChallenge">
              <BoltIcon size={18} />
            </span>
            <span>
              <strong>Eight questions, four minutes</strong>
              <span className="welcome-sub">
                One DailyChallenge each working day. Short enough to do on a break.
              </span>
            </span>
          </li>
          <li>
            <span className="welcome-icon welcome-icon-confidence">
              <QuestionIcon size={18} />
            </span>
            <span>
              <strong>You say how sure you are</strong>
              <span className="welcome-sub">
                That is how the app tells real knowledge from a lucky guess. A
                wrong answer is not a mark against you.
              </span>
            </span>
          </li>
          <li>
            <span className="welcome-icon welcome-icon-mission">
              <ClipboardCheckIcon size={18} />
            </span>
            <span>
              <strong>A mission to apply it</strong>
              <span className="welcome-sub">
                One small task, with evidence that a person checks or that is
                confirmed by the deadline.
              </span>
            </span>
          </li>
        </ul>

        <button type="button" className="btn-gradient" onClick={begin}>
          Begin your first DailyChallenge <ArrowInlineIcon size={18} />
        </button>
      </main>
    );
  }

  if (view.kind === "loading" || view.kind === "signed_out") {
    return (
      <main className="shell">
        <p className="eyebrow">LevelUp</p>
        <h1>Getting today ready</h1>
        <p className="muted">One moment.</p>
      </main>
    );
  }

  if (view.kind === "DailyChallenge") {
    return (
      <DailyChallengeRunner
        DailyChallenge={{
          DailyChallengeId: view.DailyChallengeId,
          isBaseline: view.isBaseline,
          questions: view.questions,
          answered: view.answered,
        }}
        courseId={courseId}
        missionDue={missionDue}
      />
    );
  }

  if (view.kind === "done") {
    return (
      <main className="shell">
        <p className="eyebrow">LevelUp</p>
        <h1>Today is done</h1>
        <p>{view.message}</p>
        <p className="muted">Next DailyChallenge: {view.nextAvailableOn}</p>
        <a className="btn btn-primary" href={homeHref}>
          Go to your home screen
        </a>
      </main>
    );
  }

  if (view.kind === "closed") {
    return (
      <main className="shell">
        <p className="eyebrow">LevelUp</p>
        <h1>This programme is closed</h1>
        <p className="muted">{view.reason}</p>
        <p className="muted">
          If you have another programme starting soon, its dates will appear
          here when it opens.
        </p>
      </main>
    );
  }

  if (view.kind === "empty") {
    return (
      <main className="shell">
        <p className="eyebrow">LevelUp</p>
        <h1>Nothing to answer yet</h1>
        <p className="muted">{view.reason}</p>
      </main>
    );
  }

  return (
    <main className="shell">
      <p className="eyebrow">LevelUp</p>
      <h1>We could not load today</h1>
      <p>{view.message}</p>
      <button type="button" className="btn btn-primary" onClick={retry}>
        Try again
      </button>
    </main>
  );
}
