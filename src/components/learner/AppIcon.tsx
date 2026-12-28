import Image from "next/image";

/**
 * The supplied illustration icons.
 *
 * Full-colour artwork, so they cannot inherit a tint the way a glyph does. Active
 * state is therefore shown by the pill behind the icon and the label colour,
 * while inactive icons are dimmed and slightly desaturated so the active one
 * reads first.
 *
 * The supplied filenames do not all match their best use, so the mapping is
 * declared here by function rather than taken from the file name:
 *
 *   today        banner with a star, the daily standing
 *   DailyChallenge megaphone, used on the DailyChallenge card (maps to burst)
 *   mission      rocket, the mission tab
 *   progress     bar chart with arrows, the progress tab
 *   achievements trophy window, the badges heading
 *   profile      target with a person, the profile tab
 */

const iconFileMap: Record<string, string> = {
  today: "today",
  DailyChallenge: "burst",
  mission: "mission",
  progress: "progress",
  achievements: "achievements",
  profile: "profile",
};

export type AppIconName =
  | "today"
  | "DailyChallenge"
  | "mission"
  | "progress"
  | "achievements"
  | "profile";

export function AppIcon({
  name,
  size = 24,
  dimmed = false,
  priority = false,
}: {
  name: AppIconName;
  size?: number;
  dimmed?: boolean;
  priority?: boolean;
}) {
  const fileName = iconFileMap[name] ?? name;
  return (
    <Image
      src={`/brand/icons/${fileName}-192.png`}
      alt=""
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        opacity: dimmed ? 0.55 : 1,
        filter: dimmed ? "grayscale(0.6)" : "none",
        transition: "opacity 120ms ease, filter 120ms ease",
      }}
      priority={priority}
      aria-hidden="true"
    />
  );
}
