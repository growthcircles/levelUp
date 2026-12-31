/**
 * The four use cases the demo shows on the home screen.
 *
 * The demo is deliberately four use cases, each with one example course, so the
 * picker shows the range of what LevelUp is for: new learning (Forward),
 * reinforcement (Rewind), onboarding (Onboard) and rapid product launches
 * (Sprint). All four example courses are built and openable.
 *
 * The list is fixed here rather than read from the database, so every sign in
 * sees the same four tiles. `status` is the honest flag: "ready" means the tile
 * opens the course, and "coming_soon" means the tile is shown but cannot be
 * opened.
 */

export type UseCaseStatus = "ready" | "coming_soon";

/** Which LevelUp product the tile belongs to, shown as the tile badge. */
export type UseCaseBadge =
  | "LevelUp Forward"
  | "LevelUp Rewind"
  | "LevelUp Onboard"
  | "LevelUp Sprint";

/**
 * How each use case looks: its tile hue and full-bleed card artwork.
 *
 * One registry for every screen that shows a use case, so the colour and the
 * art never drift apart. The images live in `public/usecase/` (1152x864, 4:3).
 */
export const USE_CASE_ART: Record<UseCaseBadge, { hue: number; art: string }> = {
  "LevelUp Forward": { hue: 6, art: "/usecase/forward.jpeg" },
  "LevelUp Rewind": { hue: 183, art: "/usecase/rewind.jpeg" },
  "LevelUp Onboard": { hue: 222, art: "/usecase/onboard.jpeg" },
  "LevelUp Sprint": { hue: 274, art: "/usecase/sprint.jpeg" },
};

export interface UseCaseTile {
  /** Stable key, used as the React key and as the example course's identity. */
  key: string;
  /** The LevelUp product name shown in the tile badge. */
  badge: UseCaseBadge;
  /** The example course shown as the tile title (matches its programme name once seeded). */
  name: string;
  /** Short description of the use case. */
  description: string;
  /** "ready" opens the course; "coming_soon" is shown but cannot be opened. */
  status: UseCaseStatus;
}

export const USE_CASE_TILES: UseCaseTile[] = [
  {
    key: "forward",
    badge: "LevelUp Forward",
    name: "Essentials of Merchandising",
    description:
      "New learning — managing our products, stocks, promotions and relationships.",
    status: "ready",
  },
  {
    key: "rewind",
    badge: "LevelUp Rewind",
    name: "Warehouse Safety & PPE",
    description:
      "Reinforcement — a 4-week safety and PPE refresher journey after the warehouse induction.",
    status: "ready",
  },
  {
    key: "onboard",
    badge: "LevelUp Onboard",
    name: "Hospitality Onboarding",
    description:
      "Onboarding — a 4-week new-joiner journey from company induction to the first 100 days.",
    status: "ready",
  },
  {
    key: "sprint",
    badge: "LevelUp Sprint",
    name: "Pharma Sales Launch",
    description:
      "Rapid launch — a 1-week product launch sprint for the pharma field force.",
    status: "ready",
  },
];
