import {
  BoltIcon,
  CalendarIcon,
  ClipboardIcon,
  FlameIcon,
  MedalIcon,
  StarIcon,
  TickIcon,
  TrophyIcon,
} from "../ui/Icons.tsx";

/**
 * Badge artwork.
 *
 * Eight identical medals made every badge look interchangeable, so each one is
 * now its own illustrated mark: a coloured disc with a gradient, a symbol, and a
 * shape that differs by family. Locked badges keep their colour and are dimmed,
 * because grey reads as "not for you" rather than "not yet".
 */

type BadgeFamily = "disc" | "shield" | "star" | "flag";

interface Art {
  family: BadgeFamily;
  from: string;
  to: string;
  dark: string;
  icon: (p: { size?: number }) => React.ReactElement;
}

const ART: Record<string, Art> = {
  first_burst: {
    family: "disc",
    from: "#2fd0a8",
    to: "#13989b",
    dark: "#0b6f72",
    icon: BoltIcon,
  },
  streak_7: {
    family: "star",
    from: "#ffb347",
    to: "#f07819",
    dark: "#a34c05",
    icon: FlameIcon,
  },
  five_mastered: {
    family: "shield",
    from: "#a98bf0",
    to: "#6f52c9",
    dark: "#4a3690",
    icon: StarIcon,
  },
  calibration_fixed: {
    family: "disc",
    from: "#4fc3f7",
    to: "#2196c9",
    dark: "#136b93",
    icon: TickIcon,
  },
  mission_first: {
    family: "flag",
    from: "#ffa94d",
    to: "#ef6b2a",
    dark: "#a34c05",
    icon: ClipboardIcon,
  },
  missions_all: {
    family: "flag",
    from: "#f472b6",
    to: "#c2185b",
    dark: "#8c1140",
    icon: CalendarIcon,
  },
  perfect_week: {
    family: "star",
    from: "#7ddc8f",
    to: "#2e9e57",
    dark: "#1c6b39",
    icon: CalendarIcon,
  },
  programme_complete: {
    family: "shield",
    from: "#ffd166",
    to: "#e5a11b",
    dark: "#9c6a06",
    icon: TrophyIcon,
  },
};

const FALLBACK: Art = {
  family: "disc",
  from: "#9aa9b3",
  to: "#5f6a75",
  dark: "#2e3a42",
  icon: MedalIcon,
};

/** The silhouette behind the symbol, one per family. */
function shape(family: BadgeFamily, grad: string) {
  switch (family) {
    case "shield":
      return (
        <path
          d="M32 6l20 7v15c0 12-8.5 21-20 26-11.5-5-20-14-20-26V13z"
          fill={`url(#${grad})`}
        />
      );
    case "star":
      return (
        <path
          d="M32 4l7.6 15.9 17.4 2.4-12.7 12.2 3.2 17.4L32 43.6 16.5 51.9l3.2-17.4L7 22.3l17.4-2.4z"
          fill={`url(#${grad})`}
        />
      );
    case "flag":
      return (
        <>
          <rect x="12" y="6" width="40" height="44" rx="12" fill={`url(#${grad})`} />
          <rect x="12" y="6" width="40" height="14" rx="12" fill="#ffffff" opacity="0.16" />
        </>
      );
    default:
      return <circle cx="32" cy="30" r="24" fill={`url(#${grad})`} />;
  }
}

export function BadgeArt({
  code,
  earned,
  size = 64,
}: {
  code: string;
  earned: boolean;
  size?: number;
}) {
  const art = ART[code] ?? FALLBACK;
  const Icon = art.icon;
  const gradId = `bg-${code}`;

  return (
    <span
      className="badge-art"
      style={{
        width: size,
        height: size,
        opacity: earned ? 1 : 0.45,
        filter: earned ? "none" : "grayscale(0.55)",
      }}
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        role="img"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={art.from} />
            <stop offset="100%" stopColor={art.to} />
          </linearGradient>
        </defs>
        {shape(art.family, gradId)}
        <g
          transform="translate(32 32)"
          style={{ color: "#ffffff" }}
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g transform="translate(-10 -15)">
            <Icon size={20} />
          </g>
        </g>
      </svg>
    </span>
  );
}