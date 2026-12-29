import { introVideoSource, type IntroVideoSource } from "../../lib/content/demo-course.ts";

type VideoSource = IntroVideoSource | { kind: "pending" };

/**
 * The course introduction video.
 *
 * One screen, two possible sources: the clip served from the app, or a hosted
 * adaptive stream. Which one is used is decided in lib/content/demo-course.ts,
 * so switching host never touches this component. A vertical (9:16) frame keeps
 * the player a sensible size on a phone and holds the poster before playback.
 *
 * A `source` prop lets the topic screen pass its own per-topic video slot;
 * without it the course intro clip is used. A pending source shows an explicit
 * "Video pending" state rather than a false completion.
 */
export function CourseVideo({
  title,
  onEnded,
  source,
}: {
  title: string;
  onEnded?: () => void;
  source?: VideoSource;
}) {
  const resolved = source ?? introVideoSource();

  if (resolved.kind === "pending") {
    return (
      <div className="video-frame" role="status">
        <div
          style={{
            display: "grid",
            placeItems: "center",
            height: "100%",
            padding: 16,
            textAlign: "center",
          }}
        >
          <div>
            <strong>Video pending</strong>
            <p className="muted" style={{ marginBottom: 0 }}>
              The video for this topic has not been added yet.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (resolved.kind === "vimeo") {
    return (
      <div className="video-frame">
        <iframe
          src={resolved.embedUrl}
          title={title}
          loading="lazy"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <div className="video-frame">
      <video controls playsInline preload="none" poster={resolved.poster} onEnded={onEnded}>
        <source src={resolved.src} type="video/mp4" />
        Your browser does not support the video tag.
      </video>
    </div>
  );
}
