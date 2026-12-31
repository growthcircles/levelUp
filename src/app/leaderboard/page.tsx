import type { CSSProperties } from "react";
import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { loadLearnerHome } from "../../lib/services/learner-home.ts";
import { loadLeaderboard } from "../../lib/services/leaderboard.ts";
import { BRAND_TEAL_HUE } from "../../lib/design/brand.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { BadgeArt } from "../../components/learner/BadgeArt.tsx";
import { LeaderboardCourseSelect } from "../../components/learner/LeaderboardCourseSelect.tsx";
import {
  FlameIcon,
  MedalIcon,
  StarIcon,
  TrophyIcon,
} from "../../components/ui/Icons.tsx";

/**
 * Leaderboard, 5.8.
 *
 * Weekly, within one programme, reset at the organisation's week start. Only this
 * week's points count, so someone who joined late can still top the board. A
 * learner who opted out is removed from the public list but still sees their own
 * position (5.8.6).
 */
export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const { course } = await searchParams;

  const today = localDateIn(learner.timezone);
  const home = await loadLearnerHome(learner.learnerId, today);
  const board = await loadLeaderboard(learner, { programmeId: course ?? null });
  // Common pages carry the brand teal, not a course use-case hue.
  const artStyle = { "--tile-hue": String(BRAND_TEAL_HUE) } as unknown as CSSProperties;

  const isListed = board.you
    ? board.top.some((row) => row.rank === board.you?.rank && row.points === board.you?.points)
    : false;

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, home)} />
      <main className="shell">
        <h1 style={{ fontSize: "var(--text-3xl)", margin: "4px 0 6px" }}>
          Leaderboard
        </h1>
        <p className="muted" style={{ marginBottom: 18 }}>
          This week&apos;s standings
          {board.programmeName ? ` for ${board.programmeName}` : ""}. Points reset
          every week, so what counts is this week.
        </p>

        <LeaderboardCourseSelect
          courses={board.courses}
          selectedProgrammeId={board.selectedProgrammeId}
        />

        <section className="card welcome-card has-art" style={artStyle}>
          <div className="card-head-icon">
            <h2 style={{ fontSize: "var(--text-lg)" }}>Top of the week</h2>
            <span className="head-icon">
              <TrophyIcon size={22} />
            </span>
          </div>

          {board.top.length === 0 ? (
            <p className="muted" style={{ marginBottom: 0 }}>
              No points yet this week. Take a DailyChallenge or complete a mission and you
              will appear here.
            </p>
          ) : (
            <ol className="leaderboard-list">
              {board.top.map((row, index) => {
                const medal = index === 0 ? "gold" : index === 1 ? "silver" : "bronze";
                return (
                  <li
                    key={`${row.rank}-${row.displayName}`}
                    className={row.isYou ? "leaderboard-row is-you" : "leaderboard-row"}
                  >
                    <span className={`medal medal-${medal}`} aria-hidden="true">
                      {index === 0 ? (
                        <MedalIcon size={18} />
                      ) : index === 1 ? (
                        <StarIcon size={18} />
                      ) : (
                        <FlameIcon size={18} />
                      )}
                    </span>
                    <span className="rank">{row.rank}</span>
                    <span className="name">
                      {row.displayName}
                      {row.isYou ? " (you)" : ""}
                    </span>
                    <span className="points">{row.points} pts</span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {board.you && !isListed ? (
          <section className="card welcome-card has-art" style={artStyle}>
            <div className="row-between">
              <span>
                <strong>Your position</strong>
                <br />
                <span className="muted">
                  {board.you.rank === null
                    ? "Hidden from the public board"
                    : `Rank ${board.you.rank} this week`}
                </span>
              </span>
              <span className="points">{board.you.points} pts</span>
            </div>
          </section>
        ) : null}

        {home && home.badgeCatalogue.length > 0 ? (
          <section className="card welcome-card has-art" style={artStyle}>
            <div className="row-between" style={{ marginBottom: 12 }}>
              <h2 style={{ fontSize: "var(--text-base)", marginBottom: 0 }}>
                Badges
              </h2>
              <span className="muted">
                {home.badgeCatalogue.filter((b) => b.earned).length} of{" "}
                {home.badgeCatalogue.length}
              </span>
            </div>
            <div className="lb-badges">
              {home.badgeCatalogue.map((badge) => (
                <div
                  key={badge.code}
                  className={
                    badge.earned ? "lb-badge is-earned" : "lb-badge"
                  }
                  title={badge.description}
                >
                  <BadgeArt code={badge.code} earned={badge.earned} size={38} />
                  <span className="lb-badge-name">{badge.name}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

      </main>
      <BottomNav current="leaderboard" />
    </>
  );
}
