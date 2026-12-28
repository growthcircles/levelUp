/**
 * The four courses the demo shows on the home screen.
 *
 * The demo is deliberately four courses, not a real enrolment list: three are
 * placeholders so the picker looks like a real product, and one — Essentials of
 * Merchandising — is the course actually built. The list is fixed here rather
 * than read from the database, so every sign in sees the same four cards.
 *
 * `status` is the honest flag: "ready" means the card opens the course, and
 * "coming_soon" means the card is shown but cannot be opened.
 */

export type DemoCourseStatus = "ready" | "coming_soon";

export interface DemoCourse {
  /** Stable key, used for the card's icon and as the React key. */
  key: string;
  name: string;
  description: string;
  status: DemoCourseStatus;
}

export const DEMO_COURSES: DemoCourse[] = [
  {
    key: "merchandising",
    name: "Essentials of Merchandising",
    description: "Managing Our Shelves, Managing Our Stocks, Managing Promotions, Managing Relationships.",
    status: "ready",
  },
  {
    key: "van-sales",
    name: "Essentials of Van Sales",
    description: "Plan the route, load the van and sell on the spot.",
    status: "coming_soon",
  },
  {
    key: "b2b-sales",
    name: "Essentials of B2B Sales",
    description: "Win and keep business customers on every call.",
    status: "ready",
  },
  {
    key: "marketing",
    name: "Essentials of Marketing",
    description: "The basics of brands, campaigns and the customer.",
    status: "coming_soon",
  },
];
