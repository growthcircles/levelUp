import Link from "next/link";
import type { CSSProperties } from "react";

import type { LearnerHome } from "../../lib/services/learner-home.ts";
import { USE_CASE_ART } from "@/lib/content/usecase-catalogue.ts";
import { AppIcon } from "./AppIcon.tsx";
import { CourseVideo } from "./CourseVideo.tsx";
import {
  ArrowInlineIcon,
  BoltIcon,
  CalendarIcon,
  ClipboardIcon,
  ClockIcon,
  MedallionIcon,
  PinIcon,
  SparkleIcon,
  TickIcon,
} from "../ui/Icons.tsx";

/** "due in 2 days" beats "due 2026-12-03" because the urgency is the point. */
export function dueLabel(dueAt: Date, now: Date, tz?: string): string {
  const zone = tz ?? "UTC";
  const days = Math.round(
    (new Date(dueAt.toISOString().slice(0, 10)).getTime() -
      new Date(now.toISOString().slice(0, 10)).getTime()) /
      86_400_000,
  );
  if (days < 0) return "overdue";
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  if (days <= 3) return `due in ${days} days`;
  return `due ${new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    timeZone: zone,
  }).format(dueAt)}`;
}

/** The day progress bar for one course, in the landing-card style. */
export function DayBar({ day, total, hue }: { day: number; total: number; hue?: number }) {
  const percent = total <= 0 ? 0 : Math.min(100, Math.round((day / total) * 100));
  return (
    <section
      className="card welcome-card has-art"
      style={
        {
          padding: "14px 18px",
          "--tile-hue": String(hue ?? 6),
        } as unknown as CSSProperties
      }
    >
      <div className="level-track" style={{ marginTop: 0 }}>
        <div className="level-track-labels" style={{ fontSize: 14, marginBottom: 9 }}>
          <span style={{ fontWeight: 650 }}>
            Day {day} of {total}
          </span>
          <span>{Math.max(0, total - day)} working days left</span>
        </div>
        <div
          className="track"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Programme progress"
        >
          <span className="track-fill" style={{ width: `${percent}%` }} />
          <span className="track-knob" style={{ left: `${percent}%` }}>
            <SparkleIcon size={10} />
          </span>
        </div>
      </div>
    </section>
  );
}

/**
 * The day content for one course: day bar, today's DailyChallenge, the mission, and the
 * route. Shared by Home (behind the course tabs) and the course hub page, so the
 * look is identical wherever it appears.
 */
export function TodayView({
  home,
  courseId,
  now,
  beginHref,
  imageOnly = false,
  onboard = false,
  mode,
}: {
  home: LearnerHome;
  courseId: string;
  now: Date;
  /** Where Begin goes; defaults to the DailyChallenge runner. */
  beginHref?: string;
  /** Image-only course (LevelUp Sprint): no intro video, Begin opens the lesson screen. */
  imageOnly?: boolean;
  /** LevelUp Onboard: a welcome journey, not a quiz — the card opens this week. */
  onboard?: boolean;
  /** LevelUp Forward or Rewind mode: picks the landing-card hue. */
  mode?: "forward" | "rewind";
}) {
  const missionUrgent =
    home.openMission !== null &&
    home.openMission.dueAt.getTime() - now.getTime() < 3 * 86_400_000;

  const nextStage = home.stages.find((s) => !s.inactive && s.progress < 1);

  // LevelUp Onboard: the current week of the welcome journey.
  const onboardWeeks = onboard ? home.stages.filter((s) => !s.inactive) : [];
  const onboardWeekIndex = onboardWeeks.findIndex((s) => s.progress < 1);
  const currentWeek =
    onboardWeekIndex === -1
      ? onboardWeeks[onboardWeeks.length - 1]
      : onboardWeeks[onboardWeekIndex];
  const currentWeekNumber =
    onboardWeekIndex === -1 ? onboardWeeks.length : onboardWeekIndex + 1;

  // Landing-card hue: each journey uses its own badge hue; ordinary courses
  // use their mode's (Forward 6 / Rewind 183).
  const { hue } = USE_CASE_ART[
    onboard
      ? "LevelUp Onboard"
      : imageOnly
        ? "LevelUp Sprint"
        : mode === "rewind"
          ? "LevelUp Rewind"
          : "LevelUp Forward"
  ];
  const artStyle = { "--tile-hue": String(hue) } as unknown as CSSProperties;

  return (
    <>
      <p className="location-line">
        <PinIcon size={17} /> {home.programmeName}
      </p>

      {!imageOnly && !onboard && mode !== "rewind" && home.isFirstEver ? (
        <CourseVideo title={home.programmeName ?? ""} />
      ) : null}
      {!imageOnly && !onboard && mode !== "rewind" && !home.isFirstEver ? (
        <Link className="rewatch-link" href={`/courses/${courseId}/video-intro`}>
          Rewatch intro video
        </Link>
      ) : null}

      <DayBar day={home.dayOfProgramme} total={home.programmeWorkingDays} hue={hue} />

      {onboard ? (
        <section className="card card-start welcome-card has-art" style={artStyle}>
          <span className="start-art">
            <AppIcon name="today" size={52} />
          </span>
          <p className="eyebrow eyebrow-icon">
            <SparkleIcon size={13} /> THIS WEEK
            {onboardWeeks.length > 0
              ? ` · WEEK ${currentWeekNumber} OF ${onboardWeeks.length}`
              : ""}
          </p>
          <h2>{currentWeek?.name ?? "Welcome to the team"}</h2>
          <p>
            A short welcome and a film, good-to-know cards, quick scenarios,
            one thing to do — and a check-in at the end of your week.
          </p>
          <div style={{ marginTop: 14 }}>
            <Link
              className="btn-gradient"
              href={beginHref ?? (onboard ? `/courses/${courseId}/welcome` : `/courses/${courseId}/lessons`)}
            >
              Open this week <ArrowInlineIcon size={18} />
            </Link>
          </div>
        </section>
      ) : home.DailyChallengeDoneToday ? (
        <section className="card card-start welcome-card has-art" style={artStyle}>
          <span className="start-art">
            <MedallionIcon size={46} />
          </span>
          <p className="eyebrow eyebrow-icon">
            <TickIcon size={13} /> DONE FOR TODAY
          </p>
          <h2>That&apos;s it for today. Nice work!</h2>
          <p>Come back tomorrow for your next topic.</p>
        </section>
      ) : (
        <section className="card card-start welcome-card has-art" style={artStyle}>
          <span className="start-art">
            <AppIcon name="DailyChallenge" size={52} />
          </span>
          <p className="eyebrow eyebrow-icon">
            <BoltIcon size={13} /> TODAY&apos;S CHALLENGE
          </p>
          <h2>{imageOnly ? "Four topic screens, four questions each" : "Eight questions, four minutes"}</h2>
          <p>
            You say how sure you are before each answer. That is what makes the
            score mean something.
          </p>
          <div style={{ marginTop: 14 }}>
            <Link
              className="btn-gradient"
              href={beginHref ?? `/learn?course=${courseId}&start=1`}
            >
              Begin <ArrowInlineIcon size={18} />
            </Link>
          </div>
        </section>
      )}

      {home.openMission ? (
        <section className="card card-mission welcome-card has-art" style={artStyle}>
          <p className="eyebrow eyebrow-icon">
            <ClipboardIcon size={13} /> Mission {home.openMission.ordinal} of{" "}
            {home.openMission.total}
          </p>
          <h2 style={{ fontSize: "var(--text-xl)" }}>{home.openMission.title}</h2>
          <p style={{ marginBottom: 6 }}>{home.openMission.brief}</p>
          {home.openMission.why ? (
            <p style={{ marginBottom: 10 }}>{home.openMission.why}</p>
          ) : null}
          <div className="meta-row">
            {home.openMission.suggestedMinutes ? (
              <span className="meta">
                <ClockIcon size={15} /> about {home.openMission.suggestedMinutes}{" "}
                minutes
              </span>
            ) : null}
            <span className={missionUrgent ? "meta meta-urgent" : "meta"}>
              <CalendarIcon size={15} /> {dueLabel(home.openMission.dueAt, now)}
            </span>
          </div>
          <Link className="btn btn-secondary" href={`/missions?course=${courseId}`}>
            Open the mission <ArrowInlineIcon size={17} />
          </Link>
          <p className="fine-print">
            Evidence is checked by a person, or confirmed at the deadline and
            labelled as auto accepted.
          </p>
        </section>
      ) : null}

      {home.stages.length > 0 ? (
        <section style={{ margin: "6px 0 4px" }}>
          <h2 style={{ fontSize: "var(--text-base)", marginBottom: 10 }}>
            Your route
          </h2>
          <ol className="stages">
            {home.stages.map((stage, index) => {
              const done = stage.progress >= 1;
              const started = stage.seen > 0;
              const isCurrent = nextStage?.id === stage.id;
              return (
                <li
                  key={stage.id}
                  className={
                    stage.inactive
                      ? "stage is-inactive"
                      : isCurrent
                        ? "stage is-current"
                        : done
                          ? "stage is-done"
                          : "stage"
                  }
                >
                  <span
                    className={`stage-dot ${
                      done ? "is-done" : started ? "is-started" : ""
                    }`}
                  >
                    {done ? <TickIcon size={16} /> : index + 1}
                  </span>
                  <span className="stage-name">{stage.name}</span>
                  {stage.inactive ? (
                    <span className="stage-soon">Coming soon</span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
    </>
  );
}
