"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";

import { CourseVideo } from "./CourseVideo.tsx";
import { ScenarioChecks } from "./ScenarioChecks.tsx";
import { WeeklyCheckIn } from "./WeeklyCheckIn.tsx";
import { ArrowInlineIcon, ArrowLeftInlineIcon } from "../ui/Icons.tsx";
import type { WeekContent } from "../../lib/content/onboard-course.ts";
import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";

/** One screen of the week's step-by-step flow. */
type Stage =
  | "video"
  | "welcome"
  | "goodToKnow"
  | "scenarios"
  | "task"
  | "capstone"
  | "checkIn";

/**
 * One week of the LevelUp Onboard welcome journey.
 *
 * Onboarding is not a quiz: a warm welcome note, a short film from the team,
 * one practical task, the weekly check-in — and, in the final week, the
 * first-100-days capstone. It is about helping a new joiner feel welcome,
 * valued and part of the team.
 *
 * The week is shown one screen at a time so no screen is crowded — the film
 * sits by itself on the first screen, then the welcome note, then the rest,
 * each with a Continue button that leads to the next screen.
 */
export function OnboardWeek({
  courseId,
  lessonName,
  weekNumber,
  weekCount,
  content,
  video,
  task,
  taskDone,
  capstone,
  capstoneDone,
  checkInBody,
  nextWeek,
}: {
  courseId: string;
  lessonName: string;
  weekNumber: number;
  weekCount: number;
  content: WeekContent;
  video: { kind: "file"; src: string; poster: string } | { kind: "pending" };
  /** The week's practical task (its TRY activity), or null when none. */
  task: { id: string; title: string; instructions: string } | null;
  taskDone: boolean;
  /** The end-of-journey capstone (week 4's SHOW activity), or null. */
  capstone: { id: string; title: string; instructions: string } | null;
  capstoneDone: boolean;
  /** The reflection already saved this week, or "" when there is none. */
  checkInBody: string;
  nextWeek: { id: string; name: string } | null;
}) {
  const badge = "LevelUp Onboard";
  const { hue } = USE_CASE_ART[badge];
  const title = content.title ?? lessonName;

  // The screens for this week, in order — skipping any the week does not
  // have. The film sits by itself on the first screen (owner review,
  // Dec 2026).
  const stages: Stage[] = ["video", "welcome"];
  if (content.goodToKnow.length > 0) stages.push("goodToKnow");
  if (content.scenarios.length > 0) stages.push("scenarios");
  if (task) stages.push("task");
  if (capstone) stages.push("capstone");
  stages.push("checkIn");

  const [stage, setStage] = useState<Stage>("video");
  const stageIndex = stages.indexOf(stage);
  const isLast = stageIndex === stages.length - 1;
  const next = () => {
    const nextStage = stageIndex >= 0 ? stages[stageIndex + 1] : undefined;
    if (nextStage) setStage(nextStage);
  };

  return (
    <>
      <Link className="course-back" href={`/courses/${courseId}`}>
        <ArrowLeftInlineIcon size={15} /> Back to your course
      </Link>

      {stage === "video" ? (
        <section
          className="card welcome-card has-art"
          style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
        >
          <p className="eyebrow">
            WEEK {weekNumber} OF {weekCount} · {content.theme.toUpperCase()}
          </p>
          <h1 className="welcome-title">{title}</h1>
          <CourseVideo title={title} source={video} />
        </section>
      ) : null}

      {stage === "welcome" ? (
        <section
          className="card welcome-card has-art"
          style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}
        >
          <p className="eyebrow">
            WEEK {weekNumber} OF {weekCount} · {content.theme.toUpperCase()}
          </p>
          <h1 className="welcome-title">{title}</h1>
          {content.paragraphs.map((paragraph) => (
            <p key={paragraph} style={{ marginBottom: 10 }}>
              {paragraph}
            </p>
          ))}
        </section>
      ) : null}

      {stage === "goodToKnow" && content.goodToKnow.length > 0 ? (
        <>
          <h2 style={{ fontSize: "var(--text-lg)", margin: "18px 0 4px" }}>
            Good to know
          </h2>
          {content.goodToKnow.map((card) => (
            <section
              key={card.title}
              className="card card-flat"
              style={{ padding: "14px 18px", marginTop: 10 }}
            >
              <h3 style={{ fontSize: "var(--text-base)", marginBottom: 8 }}>
                {card.title}
              </h3>
              <ul className="topic-explain">
                {card.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : null}

      {stage === "scenarios" && content.scenarios.length > 0 ? (
        <ScenarioChecks scenarios={content.scenarios} />
      ) : null}

      {stage === "task" && task ? (
        <section className="onboard-tile">
          <p className="onboard-tile-pill">
            YOUR TASK THIS WEEK · {taskDone ? "DONE" : "TO DO"}
          </p>
          <h2>{task.title}</h2>
          <p className="muted" style={{ marginBottom: 10 }}>
            {task.instructions}
          </p>
          <Link
            className="onboard-cta"
            href={`/courses/${courseId}/try?activity=${task.id}`}
          >
            {taskDone ? "View your task" : "Start the task"}
          </Link>
        </section>
      ) : null}

      {stage === "capstone" && capstone ? (
        <section className="onboard-tile">
          <p className="onboard-tile-pill">
            CAPSTONE · {capstoneDone ? "DONE" : "TO DO"}
          </p>
          <h2>{capstone.title}</h2>
          <p className="muted" style={{ marginBottom: 10 }}>
            {capstone.instructions}
          </p>
          <Link
            className="onboard-cta"
            href={`/courses/${courseId}/show?activity=${capstone.id}`}
          >
            {capstoneDone ? "View your capstone" : "Start the capstone"}
          </Link>
        </section>
      ) : null}

      {stage === "checkIn" ? (
        <WeeklyCheckIn
          courseId={courseId}
          weekLabel={title}
          survey={content.survey}
          savedBody={checkInBody}
        />
      ) : null}

      {stage === "checkIn" && nextWeek ? (
        <p style={{ marginTop: 16 }}>
          <Link
            className="btn-gradient"
            href={`/courses/${courseId}/lessons/${nextWeek.id}`}
          >
            Next week: {nextWeek.name} <ArrowInlineIcon size={18} />
          </Link>
        </p>
      ) : null}

      {!isLast ? (
        <p style={{ marginTop: 16 }}>
          <button type="button" className="btn-gradient" onClick={next}>
            Continue
          </button>
        </p>
      ) : null}
    </>
  );
}
