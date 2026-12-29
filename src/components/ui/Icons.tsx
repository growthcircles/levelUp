import Image from "next/image";

/**
 * Icon set.
 *
 * Inline SVG, no icon library, because the learner bundle budget is 300 KB
 * compressed (8.1.1). Every icon inherits `currentColor` so the palette rules
 * decide the colour rather than the artwork.
 *
 * Palette constraint 4.5: an orange icon alone on white fails the 3 to 1
 * non-text rule at 2.84. So orange icons are only ever used inside an
 * `orange-tint` chip with an adjacent label, where `orange-deep` is the colour.
 */

interface IconProps {
  size?: number;
  className?: string;
}

function svg(
  children: React.ReactNode,
  { size = 20, className }: IconProps,
  fill: "none" | "current" = "none",
) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={fill === "none" ? "currentColor" : "none"}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {children}
    </svg>
  );
}

/* ---- status: always paired with a word, never colour alone (8.4.2) ---- */

export const TickIcon = (p: IconProps) =>
  svg(<polyline points="20 6 9 17 4 12" />, p);

export const CrossIcon = (p: IconProps) =>
  svg(
    <>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </>,
    p,
  );

/* ---- earned: points, streak, level, badges ---- */

export const FlameIcon = (p: IconProps) =>
  svg(
    <path d="M12 2c1.5 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3 0-6 1-8.5z" />,
    p,
  );

export const StarIcon = (p: IconProps) =>
  svg(
    <polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.9 12 17.8 6.2 20.9 7.3 14.4 2.6 9.8 9.1 8.9" />,
    p,
  );

export const MedalIcon = (p: IconProps) =>
  svg(
    <>
      <circle cx="12" cy="15" r="5" />
      <path d="M9 10 7 3h10l-2 7" />
    </>,
    p,
  );

export const ChevronUpIcon = (p: IconProps) =>
  svg(
    <>
      <polyline points="6 15 12 9 18 15" />
    </>,
    p,
  );

export const ChevronDownIcon = (p: IconProps) =>
  svg(
    <>
      <polyline points="6 9 12 15 18 9" />
    </>,
    p,
  );

/* ---- work: DailyChallenge, mission, calendar, clock ---- */

export const BoltIcon = (p: IconProps) =>
  svg(<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" />, p);

export const ClipboardIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M9 3h6a1 1 0 0 1 1 1v1H8V4a1 1 0 0 1 1-1z" />
      <path d="M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2" />
      <line x1="9" y1="12" x2="15" y2="12" />
      <line x1="9" y1="16" x2="13" y2="16" />
    </>,
    p,
  );

export const CalendarIcon = (p: IconProps) =>
  svg(
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <line x1="8" y1="3" x2="8" y2="6" />
      <line x1="16" y1="3" x2="16" y2="6" />
    </>,
    p,
  );

export const ClockIcon = (p: IconProps) =>
  svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 16 14" />
    </>,
    p,
  );

/* ---- mockup icons: the DailyChallenge, mission and profile screens ---- */

/** The wavy line used for "Fairly sure". */
export const WaveIcon = (p: IconProps) =>
  svg(
    <path d="M3 14c2.5-4 4.5-4 7 0s4.5 4 7 0 3-2 4-2" />,
    p,
  );

/** A rosette with a tick, for "Certain". */
export const BadgeCheckIcon = ({ size = 20 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M12 2l2.2 1.6 2.7-.2 1.1 2.5 2.3 1.4-.7 2.6.7 2.6-2.3 1.4-1.1 2.5-2.7-.2L12 18l-2.2-1.6-2.7.2-1.1-2.5L3.7 12.7l.7-2.6-.7-2.6 2.3-1.4 1.1-2.5 2.7.2z" />
    <path
      d="M8.4 10.6l2.2 2.2 4.2-4.2"
      stroke="#ffffff"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </svg>
);

/** A snapped check inside a filled circle, for the chosen option. */
export const TickCircleIcon = ({ size = 22 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="12" cy="12" r="10" />
    <path
      d="M7.4 12.3l3 3 6.2-6.2"
      stroke="#ffffff"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  </svg>
);

export const BulbIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M9 17h6" />
      <path d="M10 20h4" />
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.5.4.8 1 .8 1.6V17h5.4v-1.5c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3z" />
    </>,
    p,
  );

export const ClipboardCheckIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M9 3h6a1 1 0 0 1 1 1v1H8V4a1 1 0 0 1 1-1z" />
      <path d="M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2" />
      <polyline points="9 13 11.2 15.2 15 10.6" />
    </>,
    p,
  );

export const CameraIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M3 8.5h3l1.6-2h8.8L18 8.5h3v10H3z" />
      <circle cx="12" cy="13.2" r="3.3" />
    </>,
    p,
  );

export const PhoneIcon = (p: IconProps) =>
  svg(
    <path d="M6.5 3h3l1.4 3.6-2 1.4a12 12 0 0 0 5.1 5.1l1.4-2L19 12.5v3a2.5 2.5 0 0 1-2.7 2.5A15.5 15.5 0 0 1 4 5.7 2.5 2.5 0 0 1 6.5 3z" />,
    p,
  );

export const BellIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13 6 9z" />
      <path d="M10 18.5a2 2 0 0 0 4 0" />
    </>,
    p,
  );

export const TrophyIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 5.5H5.5V7a3 3 0 0 0 3 3" />
      <path d="M16 5.5h2.5V7a3 3 0 0 1-3 3" />
      <path d="M12 13v3" />
      <path d="M9 20h6" />
      <path d="M10 20v-2h4v2" />
    </>,
    p,
  );

export const SignOutIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15" />
      <polyline points="10 8 6 12 10 16" />
      <line x1="6" y1="12" x2="16" y2="12" />
    </>,
    p,
  );

/** A ring avatar placeholder with a person inside. */
export const AvatarIcon = ({ size = 36 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <linearGradient id="avatarRing" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#189898" />
        <stop offset="55%" stopColor="#7c5cc4" />
        <stop offset="100%" stopColor="#f07819" />
      </linearGradient>
    </defs>
    <circle cx="20" cy="20" r="18" stroke="url(#avatarRing)" strokeWidth="2.6" fill="#eef3f5" />
    <circle cx="20" cy="16" r="5.2" fill="#9aa9b3" />
    <path d="M9.5 32c1.6-5.4 5.6-8 10.5-8s8.9 2.6 10.5 8" fill="#9aa9b3" />
  </svg>
);

/* ---- course topics: one shape per subject so the tile needs no colour key ---- */

export const HeartIcon = (p: IconProps) =>
  svg(
    <path d="M12 20.5S4.5 15.6 4.5 9.9A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9c0 5.7-7.5 10.6-7.5 10.6z" />,
    p,
  );

export const ChatIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M20 4H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h4v4l5-4h7a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z" />
      <line x1="8" y1="8.5" x2="16" y2="8.5" />
      <line x1="8" y1="12" x2="13" y2="12" />
    </>,
    p,
  );

export const ShieldIcon = (p: IconProps) =>
  svg(<path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />, p);

/* ---- navigation ---- */

export const ArrowRightIcon = (p: IconProps) =>
  svg(
    <>
      <line x1="4" y1="12" x2="20" y2="12" />
      <polyline points="14 6 20 12 14 18" />
    </>,
    p,
  );

export const HomeIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M4 11 12 4l8 7" />
      <path d="M6 10v9h12v-9" />
    </>,
    p,
  );

/** An ascending trend, for the Progress tab. */
export const TrendIcon = (p: IconProps) =>
  svg(
    <>
      <polyline points="3 17 9 11 14 15 21 7" />
      <polyline points="15 7 21 7 21 13" />
    </>,
    p,
  );

export const ChartIcon = (p: IconProps) =>
  svg(
    <>
      <line x1="4" y1="20" x2="4" y2="12" />
      <line x1="10" y1="20" x2="10" y2="6" />
      <line x1="16" y1="20" x2="16" y2="10" />
      <line x1="21" y1="20" x2="3" y2="20" />
    </>,
    p,
  );

export const BookIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z" />
      <line x1="8" y1="8" x2="14" y2="8" />
      <line x1="8" y1="12" x2="14" y2="12" />
    </>,
    p,
  );

export const EyeIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.5" />
    </>,
    p,
  );

export const BuildingIcon = (p: IconProps) =>
  svg(
    <>
      <rect x="4" y="3" width="16" height="18" rx="1" />
      <line x1="9" y1="8" x2="9" y2="8" />
      <line x1="15" y1="8" x2="15" y2="8" />
      <line x1="9" y1="13" x2="9" y2="13" />
      <line x1="15" y1="13" x2="15" y2="13" />
    </>,
    p,
  );

export const UserIcon = (p: IconProps) =>
  svg(
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20c0-3.6 3.1-5.6 7-5.6s7 2 7 5.6" />
    </>,
    p,
  );

/** Filled person, used on the profile icon tile. */
export const PersonIcon = ({ size = 22 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20.5c0-3.9 3.4-6.2 7.5-6.2s7.5 2.3 7.5 6.2z" />
  </svg>
);

export const UsersIcon = (p: IconProps) =>
  svg(
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20c0-3 2.5-5 6-5s6 2 6 5" />
      <path d="M16 5.5a3 3 0 0 1 0 5" />
      <path d="M18 20c0-2.5-1-4-2-5" />
    </>,
    p,
  );

/* ---- mockup additions ---- */

/** The droplet is the points unit in the mockup. */
export const DropletIcon = (p: IconProps) =>
  svg(
    <path d="M12 3c3.2 3.6 6 6.6 6 10a6 6 0 0 1-12 0c0-3.4 2.8-6.4 6-10z" />,
    p,
  );

export const PinIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15 12 21 12 21z" />
      <circle cx="12" cy="10" r="2.4" />
    </>,
    p,
  );

export const SparkleIcon = (p: IconProps) =>
  svg(
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />,
    p,
    "current",
  );

export const ArrowInlineIcon = (p: IconProps) =>
  svg(
    <>
      <line x1="4" y1="12" x2="19" y2="12" />
      <polyline points="13 6 19 12 13 18" />
    </>,
    p,
  );

export const ArrowLeftInlineIcon = (p: IconProps) =>
  svg(
    <>
      <line x1="19" y1="12" x2="4" y2="12" />
      <polyline points="6 18 12 12 6 6" />
    </>,
    p,
  );

/** Badge medallion used in the start-here card. */
export const MedallionIcon = ({ size = 44 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 48 48"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="24" cy="26" r="15" fill="#fdeacf" stroke="#f0b571" strokeWidth="2" />
    <circle cx="24" cy="26" r="10.5" fill="#f7d2a2" opacity="0.75" />
    <path
      d="M17 40l3-8 4 3 4-3 3 8-7-3z"
      fill="#e9a15c"
      opacity="0.85"
    />
    <rect
      x="20.5"
      y="22.5"
      width="7"
      height="6"
      rx="1.4"
      fill="#a95711"
    />
    <path
      d="M22 22.5v-2a2 2 0 0 1 4 0v2"
      stroke="#a95711"
      strokeWidth="1.8"
      fill="none"
    />
  </svg>
);

/* ---- connection status ---- */

export const WifiIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M2.5 8.5a15 15 0 0 1 19 0" />
      <path d="M5.5 12a10.5 10.5 0 0 1 13 0" />
      <path d="M8.5 15.5a6 6 0 0 1 7 0" />
      <line x1="12" y1="19" x2="12" y2="19.5" />
    </>,
    p,
  );

export const WifiOffIcon = (p: IconProps) =>
  svg(
    <>
      <path d="M2.5 8.5a15 15 0 0 1 6-3.3" />
      <path d="M15 5.6a15 15 0 0 1 6.5 2.9" />
      <path d="M5.5 12a10.5 10.5 0 0 1 4.2-2.3" />
      <path d="M14.8 10a10.5 10.5 0 0 1 3.7 2" />
      <path d="M8.5 15.5a6 6 0 0 1 7 0" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </>,
    p,
  );

/* ---- confidence, one icon per level so the choice is not colour only ---- */

export const QuestionIcon = (p: IconProps) =>
  svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7" />
      <line x1="12" y1="16.5" x2="12" y2="17" />
    </>,
    p,
  );

export const MinusIcon = (p: IconProps) =>
  svg(<line x1="6" y1="12" x2="18" y2="12" />, p);

export const CheckBoldIcon = (p: IconProps) =>
  svg(
    <>
      <polyline points="5 13 10 18 19 7" />
    </>,
    p,
  );

/**
 * The brand lockup.
 *
 * The mark is the real one, keyed out of the supplied artwork and served as a
 * transparent PNG, so it sits on canvas without a white plate behind it. The
 * wordmark is set in the page font rather than baked into the image, because the
 * image version is illegible below about 40 px on a phone.
 */
export const Logo = ({ size = 30 }: { size?: number }) => {
  // The mark is 134 by 128, so keep its aspect ratio rather than squaring it.
  const width = Math.round((size * 134) / 128);
  return (
    <span className="brand-lockup">
      <Image
        src="/brand/levelup-mark.png"
        alt=""
        width={width}
        height={size}
        style={{ display: "block", height: size, width: "auto" }}
        aria-hidden="true"
        priority
      />
      <span className="brand-name">LevelUp</span>
      <span className="brand-by">by Gameplan</span>
    </span>
  );
};

/** The full supplied lockup, used where there is room for it. */
export const LogoLockup = ({ height = 56 }: { height?: number }) => {
  const width = Math.round((height * 1174) / 526);
  return (
    <Image
      src="/brand/levelup-lockup@2x.png"
      alt="LevelUp by Gameplan"
      width={width}
      height={height}
      style={{ display: "block", height, width: "auto" }}
      priority
    />
  );
};
