import type { CSSProperties } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { loadLearnerHome } from "../../lib/services/learner-home.ts";
import { loadScenarioCourses } from "../../lib/services/scenarios.ts";
import { POINT_RULES } from "../../lib/domain/points.ts";
import { BRAND_TEAL_HUE } from "../../lib/design/brand.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { ScenarioCard } from "../../components/learner/ScenarioCard.tsx";

/**
 * Scenarios: twice a week, one bonus scenario card per enrolled course.
 *
 * Each card is a real moment from the job with a quick decision and instant
 * feedback. A first-try correct answer earns a small points bonus (awarded
 * server side through the ledger). A slot's card is replaced when the next
 * slot opens, so nothing piles up.
 */
export default async function ScenariosPage() {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const today = localDateIn(learner.timezone);
  const home = await loadLearnerHome(learner.learnerId, today);
  const courses = await loadScenarioCourses(
    learner.learnerId,
    learner.timezone,
    learner.weekStart,
  );
  const withCards = courses.filter((course) => course.slot !== null);
  const artStyle = {
    "--tile-hue": String(BRAND_TEAL_HUE),
  } as unknown as CSSProperties;

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, home)} />
      <main className="shell">
        <h1 style={{ fontSize: "var(--text-3xl)", margin: "4px 0 6px" }}>
          Scenarios
        </h1>
        <p className="muted" style={{ marginBottom: 18 }}>
          Twice a week, every course deals you a scenario card — a real moment
          from the job, a quick decision, and a chance at +
          {POINT_RULES.scenarioCorrect} bonus points.
        </p>

        {withCards.length === 0 ? (
          <section className="card welcome-card has-art" style={artStyle}>
            <h2>No scenario cards yet</h2>
            <p className="muted">
              Scenario cards appear on the courses you are enrolled on. Once you
              join a course, its next card will be waiting here.
            </p>
            <Link className="btn-gradient" href="/home">
              Go to your courses
            </Link>
          </section>
        ) : (
          withCards.map((course) => (
            <section
              key={course.programmeId}
              className="card welcome-card has-art"
              style={artStyle}
            >
              <p className="eyebrow">{course.badge.toUpperCase()} · SCENARIO</p>
              <h2 style={{ fontSize: "var(--text-xl)", marginBottom: 10 }}>
                {course.programmeName}
              </h2>
              {course.slot ? (
                <ScenarioCard
                  programmeId={course.programmeId}
                  slot={course.slot.slot}
                  scenario={course.slot.scenario}
                  answered={course.slot.answered}
                  nextSlotLabel={course.slot.nextSlotLabel}
                  points={POINT_RULES.scenarioCorrect}
                />
              ) : null}
              <p className="muted" style={{ marginTop: 10, marginBottom: 0 }}>
                {course.answeredCount} scenario
                {course.answeredCount === 1 ? "" : "s"} done ·{" "}
                {course.earnedPoints} bonus pts earned
              </p>
            </section>
          ))
        )}
      </main>
      <BottomNav current="scenarios" />
    </>
  );
}
