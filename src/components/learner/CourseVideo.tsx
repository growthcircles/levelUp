import { introVideoSource } from "../../lib/content/demo-course.ts";

/**
 * The course introduction video.
 *
 * One screen, two possible sources: the clip served from the app, or a hosted
 * adaptive stream. Which one is used is decided in lib/content/demo-course.ts,
 * so switching host never touches this component. A vertical (9:16) frame keeps
 * the player a sensible size on a phone and holds the poster before playback.
 */
export function CourseVideo({
  title,
  onEnded,
}: {
  title: string;
  onEnded?: () => void;
}) {
  const source = introVideoSource();

  if (source.kind === "vimeo") {
    return (
      <div className="video-frame">
        <iframe
          src={source.embedUrl}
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
      <video controls playsInline preload="none" poster={source.poster} onEnded={onEnded}>
        <source src={source.src} type="video/mp4" />
        Your browser does not support the video tag.
      </video>
    </div>
  );
}
