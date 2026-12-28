import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { loadLearnerHome } from "../../lib/services/learner-home.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { TickIcon } from "../../components/ui/Icons.tsx";

/**
 * Progress, rebuilt (owner decision, Dec 2026: replaces the Missions tab).
 *
 * Version 1 shows what the learner already earns as a by-product of the daily
 * loop: points, streak, days completed, questions answered, mastered topics
 * and the next badge. The knowledge-gain figures (pre vs post assessment)
 * arrive with the curriculum engine and will slot into this page.
 */
export default async function ProgressPage() {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const home = await loadLearnerHome(
    learner.learnerId,
    localDateIn(learner.timezone),
  );

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, home)} />
      <main className="shell">
        <h1 style={{ fontSize: "var(--text-3xl)", margin: "4px 0 14px" }}>
          Progress
        </h1>

        {!home ? (
          <section className="card card-flat">
            <h2>No course yet</h2>
            <p className="muted">
              Once you join a course, your points, streak and topics appear
              here.
            </p>
          </section>
        ) : (
          <>
            <section className="card card-flat">
              <h2>This week</h2>
              <div className="stat-row">
                <div className="stat">
                  <span className="stat-value">{home.points}</span>
                  <span className="stat-label">Points</span>
                </div>
                <div className="stat">
                  <span className="stat-value">{home.streak.current}</span>
                  <span className="stat-label">Day streak</span>
                </div>
                <div className="stat">
                  <span className="stat-value">
                    {home.totals.DailyChallengesCompleted}
                  </span>
                  <span className="stat-label">Days done</span>
                </div>
              </div>
              <p className="muted">
                Longest streak {home.streak.longest} days ·{" "}
                {home.badgesEarned} badges earned
              </p>
            </section>

            <section className="card card-flat">
              <h2>Learning so far</h2>
              <div className="stat-row">
                <div className="stat">
                  <span className="stat-value">
                    {home.totals.questionsAnswered}
                  </span>
                  <span className="stat-label">Questions answered</span>
                </div>
                <div className="stat">
                  <span className="stat-value">{home.totals.masteredItems}</span>
                  <span className="stat-label">Mastered</span>
                </div>
              </div>
              {home.calibration.measured && home.calibration.wrongRate !== null ? (
                <p className="muted">
                  Of the answers you were certain about,{" "}
                  {Math.round(home.calibration.wrongRate * 100)}% were wrong.
                  Confidence is checked, not assumed.
                </p>
              ) : null}
            </section>

            {home.stages.length > 0 ? (
              <section className="card card-flat">
                <h2>Topics</h2>
                <ol className="stages">
                  {home.stages.map((stage, index) => (
                    <li
                      key={stage.id}
                      className={stage.progress >= 1 ? "stage is-done" : "stage"}
                    >
                      <span
                        className={`stage-dot ${
                          stage.progress >= 1
                            ? "is-done"
                            : stage.seen > 0
                              ? "is-started"
                              : ""
                        }`}
                      >
                        {stage.progress >= 1 ? <TickIcon size={16} /> : index + 1}
                      </span>
                      <span className="stage-name">{stage.name}</span>
                      <span className="muted" style={{ marginLeft: "auto" }}>
                        {Math.round(stage.progress * 100)}%
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {home.nextBadges.length > 0 && home.nextBadges[0] ? (
              <section className="card card-flat">
                <h2>Next badge</h2>
                <p className="muted">
                  <strong>{home.nextBadges[0].name}</strong> —{" "}
                  {home.nextBadges[0].remaining ?? "keep going to earn it"}.
                </p>
              </section>
            ) : null}
          </>
        )}
      </main>
      <BottomNav current="progress" />
    </>
  );
}
