import Link from "next/link";

import { ChartIcon, ClipboardIcon, HomeIcon, Logo } from "../ui/Icons.tsx";

/**
 * Learner app bar.
 *
 * Three destinations only, because a learner needs three: today, missions,
 * progress. No settings, no profile, no menu. Anything else is a distraction
 * from a four minute task.
 */
export function LearnerBar() {
  return (
    <div className="appbar">
      <div className="appbar-inner">
        <Link href="/home" style={{ textDecoration: "none" }}>
          <Logo />
        </Link>
        <nav className="admin-nav" aria-label="Main" style={{ gap: 2 }}>
          <Link href="/home">
            <HomeIcon size={16} />
            Today
          </Link>
          <Link href="/missions">
            <ClipboardIcon size={16} />
            Missions
          </Link>
          <Link href="/home#progress">
            <ChartIcon size={16} />
            Progress
          </Link>
        </nav>
      </div>
    </div>
  );
}