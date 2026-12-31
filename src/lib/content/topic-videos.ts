import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Per-topic video slots (demo readiness).
 *
 * One slot per built WATCH topic: LevelUp Forward's single topic ("Protecting
 * Our Shelf Space") and LevelUp Onboard's four weekly topics. Drop a real clip
 * into `public/videos` with the filename below and it plays automatically;
 * until it lands, the placeholder clip is used. If neither file exists, the
 * screen shows an explicit "Video pending" state instead of a false completion.
 */
export interface TopicVideoFile {
  src: string;
  poster: string;
}

export type TopicVideoSource =
  | { kind: "file"; src: string; poster: string }
  | { kind: "pending" };

/** The real clip slot per topic name. */
const TOPIC_VIDEO_SLOTS: Record<string, TopicVideoFile> = {
  // LevelUp Forward — the "Managing Our Products" lesson's built topic. The
  // clip is the owner's "Managing Our Products" film (72 s, portrait 9:16).
  "Protecting Our Shelf Space": {
    src: "/videos/managing-our-products.mp4",
    poster: "/videos/managing-our-products.jpg",
  },
  // LevelUp Onboard — Hospitality Onboarding: one WATCH clip per week.
  // Week 1 ("Welcome to the Company") uses the CEO welcome film (diyafa.mp4).
  "Welcome to the Company": {
    src: "/videos/diyafa.mp4",
    poster: "/videos/diyafa.jpg",
  },
  "What Success Looks Like": {
    src: "/videos/onboard-02-success.mp4",
    poster: "/videos/onboard-02-success.jpg",
  },
  "Your Stakeholders": {
    src: "/videos/onboard-03-stakeholders.mp4",
    poster: "/videos/onboard-03-stakeholders.jpg",
  },
  "Your First 100 Days": {
    src: "/videos/onboard-04-first-100-days.mp4",
    poster: "/videos/onboard-04-first-100-days.jpg",
  },
};

const PLACEHOLDER: TopicVideoFile = {
  src: "/videos/opening_ver2.mp4",
  poster: "/videos/opening_ver2.jpg",
};

function publicFileExists(webPath: string): boolean {
  return existsSync(join(process.cwd(), "public", webPath.replace(/^\//, "")));
}

/**
 * Resolve the video for a topic: the real clip when it exists, else the
 * placeholder, else "pending".
 */
export function topicVideoFor(topicName: string | undefined): TopicVideoSource {
  if (!topicName) {
    return publicFileExists(PLACEHOLDER.src)
      ? { kind: "file", src: PLACEHOLDER.src, poster: PLACEHOLDER.poster }
      : { kind: "pending" };
  }
  // Exact match first (fast path).
  let slot = TOPIC_VIDEO_SLOTS[topicName];
  if (!slot) {
    // Case-insensitive fallback: topic names from the DB can differ in
    // capitalisation from the slot keys (e.g. seeded data vs hand-written map).
    const match = Object.entries(TOPIC_VIDEO_SLOTS).find(
      ([key]) => key.toLowerCase() === topicName.toLowerCase(),
    );
    slot = match ? match[1] : undefined;
  }
  if (slot && publicFileExists(slot.src)) {
    return {
      kind: "file",
      src: slot.src,
      poster: publicFileExists(slot.poster) ? slot.poster : PLACEHOLDER.poster,
    };
  }
  if (publicFileExists(PLACEHOLDER.src)) {
    return { kind: "file", src: PLACEHOLDER.src, poster: PLACEHOLDER.poster };
  }
  return { kind: "pending" };
}
