import {
  BoltIcon,
  CalendarIcon,
  CheckBoldIcon,
  ClipboardIcon,
  FlameIcon,
  MedalIcon,
  StarIcon,
  TickIcon,
} from "../ui/Icons.tsx";

/**
 * Badge artwork.
 *
 * Eight identical medals made every badge look interchangeable, so each one now
 * has its own icon and its own hue. A locked badge keeps its colour and
 * illustration, dimmed rather than greyed to a line, because a grey icon reads as
 * "not for you" rather than "not yet".
 */

const BADGE_STYLE: Record<
  string,
  { icon: (p: { size?: number }) => React.ReactElement; tint: string; ink: string }
> = {
  first_burst: {
    icon: BoltIcon,
    tint: "#ecf7f7",
    ink: "#0e7b7e",
  },
  streak_7: {
    icon: FlameIcon,
    tint: "#fef4e9",
    ink: "#ad580e",
  },
  five_mastered: {
    icon: StarIcon,
    tint: "#f3f0fb",
    ink: "#5b4b9e",
  },
  calibration_fixed: {
    icon: TickIcon,
    tint: "#ecf7f7",
    ink: "#0e7b7e",
  },
  mission_first: {
    icon: ClipboardIcon,
    tint: "#fef4e9",
    ink: "#ad580e",
  },
  missions_all: {
    icon: ClipboardIcon,
    tint: "#f3f0fb",
    ink: "#5b4b9e",
  },
  perfect_week: {
    icon: CalendarIcon,
    tint: "#ecf7f7",
    ink: "#0e7b7e",
  },
  programme_complete: {
    icon: MedalIcon,
    tint: "#fef4e9",
    ink: "#ad580e",
  },
};

const FALLBACK = {
  icon: CheckBoldIcon,
  tint: "#ecf7f7",
  ink: "#0e7b7e",
};

export function BadgeTile({
  code,
  earned,
  size = 22,
}: {
  code: string;
  earned: boolean;
  size?: number;
}) {
  const style = BADGE_STYLE[code] ?? FALLBACK;
  const Icon = style.icon;

  return (
    <span
      className="badge-tile"
      style={{
        background: style.tint,
        color: style.ink,
        // Locked badges keep their hue but sit back, so the shelf looks like a
        // set of goals rather than a row of failures. The border below carries
        // the boundary, because a dimmed icon alone falls under 3 to 1.
        opacity: earned ? 1 : 0.7,
        filter: earned ? "none" : "grayscale(0.2)",
        border: earned ? "1.5px solid transparent" : "1.5px dashed var(--line-strong)",
      }}
    >
      <Icon size={size} />
    </span>
  );
}