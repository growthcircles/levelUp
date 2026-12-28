import Link from "next/link";

import { AppIcon, type AppIconName } from "./AppIcon.tsx";

/**
 * Learner bottom navigation.
 *
 * Three destinations, not five. The reference product ships Home, Feed, Journey,
 * Badges and Ranks, which is an app to browse rather than a four minute daily
 * task. Feed and Ranks are outside Phase 1 anyway.
 *
 * The icons are the supplied illustrations. They are full colour, so the active
 * state is carried by the pill and the label weight, and the inactive ones are
 * dimmed rather than tinted.
 */
export function BottomNav({
  current,
  courseId,
}: {
  current: "home" | "missions" | "leaderboard" | "profile";
  /**
   * The course the learner is currently viewing, when the page is course scoped.
   * Carried into the Missions link so switching screens does not silently switch
   * course back to the most recent enrolment.
   */
  courseId?: string;
}) {
  const items: Array<{
    key: "home" | "missions" | "leaderboard" | "profile";
    href: string;
    label: string;
    icon: AppIconName;
  }> = [
    {
      key: "home",
      href: courseId ? `/home?course=${courseId}` : "/home",
      label: "Courses",
      icon: "today",
    },
    {
      key: "missions",
      href: courseId ? `/missions?course=${courseId}` : "/missions",
      label: "Missions",
      icon: "mission",
    },
    {
      key: "leaderboard",
      href: "/leaderboard",
      label: "Leaderboard",
      icon: "achievements",
    },
    { key: "profile", href: "/profile", label: "Profile", icon: "profile" },
  ];

  return (
    <nav className="bottom-nav" aria-label="Main">
      {items.map(({ key, href, label, icon }) => {
        const active = key === current;
        return (
          <Link
            key={key}
            href={href}
            className={active ? "bottom-nav-item is-active" : "bottom-nav-item"}
            aria-current={active ? "page" : undefined}
          >
            <span className="nav-icon">
              <AppIcon name={icon} size={24} dimmed={!active} priority />
            </span>
            <span className="nav-label">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}