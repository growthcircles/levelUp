/**
 * LevelUp Sprint — Pharma Sales Launch (image-only course).
 *
 * One lesson, four topic screens and no videos: each topic shows a full-width
 * illustration with a short explanation, then a few quick questions. The
 * illustration is looked up by topic name so the lesson screen and the content
 * stay in step.
 */

/** The Sprint example course, matched by name like the other content lookups. */
export const SPRINT_COURSE_NAME = "Pharma Sales Launch";

export function isSprintCourse(name: string | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === SPRINT_COURSE_NAME.toLowerCase();
}

export interface TopicImage {
  /** Public path, under `public/sprint/`. */
  src: string;
  alt: string;
  /** Teaching points shown under the picture before the questions. */
  explanation: string[];
}

/** One full-width illustration per topic screen (large 16:9 photo-style art). */
const TOPIC_IMAGES: Record<string, TopicImage> = {
  "Meet Relivon Rapid 650": {
    src: "/sprint/01-meet.jpg",
    alt: "Relivon Rapid 650 tube and carton beside a glass of water with an effervescent tablet dissolving",
    explanation: [
      "Relivon Rapid 650 is an effervescent paracetamol tablet — 650 mg of paracetamol in every tablet.",
      "It is dissolved in a glass of water (about 150 ml) and is ready in about 30 seconds.",
      "It comes in lemon flavour and is suitable for adults and children aged 12 and over.",
      "It relieves headache, fever, muscle aches and dental pain.",
      "Compared with standard paracetamol tablets it has a higher 650 mg strength (standard is 500 mg) and dissolves in water, so it is faster and easier to swallow.",
    ],
  },
  "Packs & Variants": {
    src: "/sprint/02-packs.jpg",
    alt: "Relivon Rapid 650 packs: 10-tablet lemon carton, 20-tablet lemon tube and 20-tablet orange tube",
    explanation: [
      "Relivon Rapid 650 comes in three packs: a 10-tablet lemon carton, a 20-tablet lemon tube and a 20-tablet orange tube.",
      "The 10-tablet lemon carton is the trial-size entry pack — ideal for first-time buyers.",
      "The 20-tablet tubes are the standard pack for regular users, in two flavours: lemon and orange.",
      "Every pack contains the same 650 mg paracetamol effervescent tablets.",
    ],
  },
  "Displaying & Merchandising": {
    src: "/sprint/03-display.jpg",
    alt: "Relivon Rapid 650 displayed at eye level in a pharmacy shelf with a NEW shelf talker and counter unit",
    explanation: [
      "Display Relivon Rapid 650 at eye level in the pain and fever bay, right next to the Relivon 500 range.",
      "Place the NEW! shelf talker above the shelf to announce the launch — “Fast effective relief”.",
      "Put the Relivon Rapid 650 counter display unit at the pharmacy counter or till point for impulse sales.",
      "Keep the shelf front-facing with labels out and no gaps, and rotate stock first in, first out.",
    ],
  },
  "Competitors & Pricing": {
    src: "/sprint/04-competitors.jpg",
    alt: "Relivon Rapid 650 BEST VALUE AED 5.99 compared with Competitor A, Competitor B and Competitor C",
    explanation: [
      "Relivon Rapid 650 is the Best Value pack at AED 5.99.",
      "Competitor A (standard paracetamol box) costs AED 11.50.",
      "Competitor B (orange effervescent tube) costs AED 10.99.",
      "Competitor C (navy premium box) is the most expensive at AED 12.49.",
      "The pricing message: Best value — the lowest price of the four, with 650 mg strength and two flavours.",
    ],
  },
};

/** The illustration for a topic name, or null when the topic has none. */
export function topicImageFor(topicName: string | undefined): TopicImage | null {
  return topicName ? TOPIC_IMAGES[topicName] ?? null : null;
}
