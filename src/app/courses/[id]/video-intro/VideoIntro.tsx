"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { ArrowInlineIcon } from "../../../../components/ui/Icons.tsx";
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
    <section className="card welcome-card">
      <p className="video-warning italic">
        In case you are viewing this in a public or work place, ensure you
        are wearing earphones.
      </p>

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
        className={videoEnded || isRewind ? "btn-gradient" : "btn-gradient btn-disabled"}
        href={isRewind ? `/courses/${courseId}/lessons` : `/courses/${courseId}/pre-course`}
        aria-disabled={!videoEnded && !isRewind}
        onClick={(e) => {
          if (!videoEnded && !isRewind) {
            e.preventDefault();
          }
        }}
      >
        {isRewind ? "Continue to lessons" : "Begin pre course assessment"}
        <ArrowInlineIcon size={18} />
      </Link>

      <p className="muted welcome-note" style={{ marginTop: 12 }}>
        {isRewind
          ? "This course has no video. Continue to the lessons."
          : videoEnded
          ? "Video complete. You can now begin the pre-course assessment."
          : "Watch the full video to unlock the assessment."}
      </p>
    </section>
  );
}
