import { redirect } from "next/navigation";

import { currentLearner, localDateIn } from "../../lib/auth/session.ts";
import { learnerHeaderProps } from "../../lib/auth/header-props.ts";
import { loadLearnerHome } from "../../lib/services/learner-home.ts";
import { AppHeader } from "../../components/learner/AppHeader.tsx";
import { BottomNav } from "../../components/learner/BottomNav.tsx";
import { BadgeArt } from "../../components/learner/BadgeArt.tsx";
import { AppIcon } from "../../components/learner/AppIcon.tsx";

/**
 * Badges.
 *
 * Every badge, earned or not, because a locked badge with its condition stated
 * is a goal. A wall of padlocks with no explanation is decoration.
 */
export default async function BadgesPage() {
  const learner = await currentLearner();
  if (!learner) redirect("/login");

  const home = await loadLearnerHome(
    learner.learnerId,
    localDateIn(learner.timezone),
  );

  const catalogue = home?.badgeCatalogue ?? [];
  const earned = catalogue.filter((b) => b.earned);

  return (
    <>
      <AppHeader {...learnerHeaderProps(learner, home)} />
      <main className="shell">
        <div className="page-head">
          <h1 style={{ fontSize: "var(--text-3xl)" }}>Badges</h1>
          <AppIcon name="achievements" size={40} />
        </div>
        <p className="muted" style={{ marginBottom: 18 }}>
          {earned.length} of {catalogue.length} won. Each one states its
          condition, so you know what it takes.
        </p>

        <div className="badge-shelf badge-shelf-wide">
          {catalogue.map((badge) => (
            <div
              key={badge.code}
              className={badge.earned ? "shelf-item is-earned" : "shelf-item"}
            >
              <BadgeArt code={badge.code} earned={badge.earned} size={72} />
              <span className="shelf-name">{badge.name}</span>
              <span className="shelf-cond">{badge.description}</span>
              <span className={badge.earned ? "shelf-won" : "shelf-state"}>
                {badge.earned ? "Won" : (badge.remaining ?? "Locked")}
              </span>
            </div>
          ))}
        </div>

      </main>
      <BottomNav current="leaderboard" />
    </>
  );
}