"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";

import { ArrowInlineIcon } from "../../../../components/ui/Icons.tsx";

  import { USE_CASE_ART } from "../../../../lib/content/usecase-catalogue.ts";
import { introVideoSource } from "../../../../lib/content/demo-course.ts";

/**
 * Client component for the video introduction card.
 *
 * Tracks whether the intro video has ended and gates the pre-course assessment button
 * until playback completes.
 */
export function VideoIntro({
  courseId,
  courseName,
  mode,
}: {
  courseId: string;
  courseName: string;
  /** LevelUp Forward or Rewind mode. Defaults to forward. */
  mode?: "forward" | "rewind";
}) {
  const isRewind = mode === "rewind";

  const { hue } = USE_CASE_ART[isRewind ? "LevelUp Rewind" : "LevelUp Forward"];

  const badge = isRewind ? "LevelUp Rewind" : "LevelUp Forward";
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoEnded, setVideoEnded] = useState(false);
  const source = introVideoSource();

  // A learner who already watched this course's intro unlocks the button at
  // once: the gate only enforces on the FIRST visit (owner review, Dec 2026 —
  // going back and being forced to rewatch was rejected).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(`levelup.intro.${courseId}`) === "1") {
        setVideoEnded(true);
      }
    } catch {
      // Storage unavailable (private mode etc.): fall back to watching again.
    }
  }, [courseId]);

  const handleVideoEnded = () => {
    setVideoEnded(true);
    try {
      window.localStorage.setItem(`levelup.intro.${courseId}`, "1");
    } catch {
      // Ignore: the gate simply re-arms next visit.
    }
  };

  return (
    <section className="card welcome-card has-art"
               style={{ "--tile-hue": String(hue) } as unknown as CSSProperties}>
      <p className="video-warning italic">
        In case you are viewing this in a public or work place, ensure you
        are wearing earphones.
      </p>

      <h2 className="video-title italic">
        Before you begin this course, watch this video which will give you an overview of the course
      </h2>

      {/* Rewind courses have no video: skip the intro clip entirely. */}
      {!isRewind && (
      <div className="video-frame">
        {source.kind === "vimeo" ? (
          <iframe
            src={source.embedUrl}
            title={courseName}
            loading="lazy"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <video
            ref={videoRef}
            controls
            playsInline
            preload="metadata"
            poster={source.poster}
            onEnded={handleVideoEnded}
          >
            <source src={source.src} type="video/mp4" />
            Your browser does not support the video tag.
          </video>
        )}
      </div>
      )}

      <Link
        className="btn-gradient"
        href={isRewind ? `/courses/${courseId}/lessons` : `/courses/${courseId}/pre-course`}
      >
        {isRewind ? "Continue to lessons" : "Continue"}
        <ArrowInlineIcon size={18} />
      </Link>

      <p className="muted welcome-note" style={{ marginTop: 12 }}>
        {isRewind
          ? "This course has no video. Continue to the lessons."
          : videoEnded
          ? "Video complete. You can now continue to the pre-course assessment."
          : "Watch the video, then continue — or continue now."
        }
      </p>
    </section>
  );
}
