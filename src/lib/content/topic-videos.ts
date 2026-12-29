import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Per-topic video slots (demo readiness).
 *
 * Drop the real clip into `public/videos` with the filename below and it plays
 * automatically; until it lands, the placeholder clip is used. If neither file
 * exists, the screen shows an explicit "Video pending" state instead of a
 * false completion.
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
  "Protecting Our Shelf Space": {
    src: "/videos/protecting-our-shelf-space.mp4",
    poster: "/videos/protecting-our-shelf-space.jpg",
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
  const slot = topicName ? TOPIC_VIDEO_SLOTS[topicName] : undefined;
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
