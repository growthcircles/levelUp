"use client";

import { useCallback, useEffect, useState } from "react";

import {
  ArrowInlineIcon,
  BulbIcon,
  CameraIcon,
  ClipboardCheckIcon,
  ClockIcon,
  TickCircleIcon,
  TickIcon,
} from "../ui/Icons.tsx";

interface MissionView {
  title: string;
  brief: string;
  why: string;
  doneCriteria: string;
  evidenceType: "photo_required" | "photo_optional" | "text_only";
  captionMinChars: number;
  suggestedMinutes: number | null;
}

type State =
  | { kind: "loading" }
  | { kind: "none_due"; nextOpensOn: string | null; message: string }
  | {
      kind: "open";
      rowId: string;
      mission: MissionView;
      dueAt: string;
      submission: { status: string; rejectReason: string | null } | null;
    }
  | { kind: "error"; message: string };

async function load(): Promise<State> {
  try {
    // The course hub links here with ?course=<programme>, so the mission shown is
    // that programme's. Without it the most recent enrolment is used.
    const course = new URLSearchParams(window.location.search).get("course");
    const url = course ? `/api/missions?course=${encodeURIComponent(course)}` : "/api/missions";
    const res = await fetch(url);
    if (res.status === 401) {
      return { kind: "error", message: "Please sign in again." };
    }
    const data = (await res.json()) as Record<string, unknown>;
    if (data.status === "none_due") {
      return {
        kind: "none_due",
        nextOpensOn: (data.nextOpensOn as string | null) ?? null,
        message: String(data.message ?? ""),
      };
    }
    if (data.status === "open") {
      return {
        kind: "open",
        rowId: String(data.rowId),
        mission: data.mission as MissionView,
        dueAt: String(data.dueAt),
        submission:
          (data.submission as {
            status: string;
            rejectReason: string | null;
          } | null) ?? null,
      };
    }
    return { kind: "error", message: "Unexpected response." };
  } catch {
    return {
      kind: "error",
      message: "No connection. Check your signal and try again.",
    };
  }
}

/**
 * The mission screen body.
 *
 * Split out of the page so the page can stay a server component. That is what
 * gives this screen a real header and bottom navigation, which it previously
 * lacked because a client component cannot read the session.
 */
export function MissionScreen({ courseId }: { courseId?: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [caption, setCaption] = useState("");
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [support, setSupport] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Back links stay inside the course the learner came from. Without the course
  // param, /home lands on the most recent enrolment, which can be a different
  // course entirely.
  const backHref = courseId ? `/home?course=${courseId}` : "/home";
  const missionsHref = courseId ? `/missions?course=${courseId}` : "/missions";

  /**
   * Upload the photo as soon as it is chosen, rather than at submit time.
   *
   * A four minute app cannot afford a thirty second upload at the end, and a
   * failure there would lose the caption the learner just wrote. The server
   * strips EXIF and returns the stored path, which is what the submission sends.
   */
  const uploadPhoto = useCallback(async (file: File) => {
    setUploadError(null);
    setUploading(true);
    setPhotoPath(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/missions/evidence", {
        method: "POST",
        body: form,
      });
      const data = (await res.json()) as { ok?: boolean; path?: string; error?: string };
      if (!res.ok || !data.ok || !data.path) {
        setUploadError(data.error ?? "That photo could not be uploaded. Try again.");
        return;
      }
      setPhotoPath(data.path);
    } catch {
      setUploadError("No connection. The photo was not uploaded.");
    } finally {
      setUploading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next = await load();
      if (!cancelled) setState(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const submit = useCallback(async () => {
    if (state.kind !== "open") return;
    setBusy(true);
    setErrors([]);
    try {
      const res = await fetch("/api/missions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rowId: state.rowId, caption, photoPath }),
      });
      const data = (await res.json()) as {
        status?: string;
        errors?: string[];
        error?: string;
        supportMessage?: string | null;
      };

      if (data.status === "invalid") {
        setErrors(data.errors ?? ["That evidence could not be accepted."]);
        return;
      }
      if (!res.ok) {
        setErrors([data.error ?? "Could not save your evidence."]);
        return;
      }
      setSupport(data.supportMessage ?? null);
      setState({
        ...state,
        submission: { status: "submitted", rejectReason: null },
      });
    } catch {
      setErrors(["No connection. Your evidence has not been sent."]);
    } finally {
      setBusy(false);
    }
  }, [state, caption, photoPath]);

  if (state.kind === "loading") {
    return (
      <main className="shell">
        <h1>Loading your mission</h1>
        <p className="muted">One moment.</p>
      </main>
    );
  }

  if (state.kind === "error") {
    return (
      <main className="shell">
        <h1>We could not load your mission</h1>
        <p>{state.message}</p>
        <a className="btn btn-primary" href={missionsHref}>
          Try again
        </a>
      </main>
    );
  }

  if (state.kind === "none_due") {
    return (
      <main className="shell">
        <h1>No mission open</h1>
        <p className="muted">{state.message}</p>
        {state.nextOpensOn ? (
          <p className="muted">Next mission opens on {state.nextOpensOn}.</p>
        ) : null}
        <a className="btn btn-secondary" href={backHref}>
          Back to today
        </a>
      </main>
    );
  }

  const m = state.mission;
  const needsPhoto = m.evidenceType === "photo_required";
  const submitted =
    state.submission !== null && state.submission.status !== "rejected";

  if (support) {
    return (
      <main className="shell">
        <p className="eyebrow">Mission submitted</p>
        <h1>Thank you for telling us</h1>
        <p>{support}</p>
        <a className="btn btn-primary" href={backHref}>
          Back to today
        </a>
      </main>
    );
  }

  return (
    <main className="shell">
      <p className="eyebrow eyebrow-icon">
        <ClipboardCheckIcon size={14} /> Mission
      </p>
      <h1 style={{ fontSize: "var(--text-3xl)", marginBottom: 14 }}>{m.title}</h1>

      <section className="brief-card">
        <div className="brief-block">
          <span className="brief-icon brief-icon-do">
            <ClipboardCheckIcon size={16} />
          </span>
          <div>
            <h3>What to do</h3>
            <p>{m.brief}</p>
          </div>
        </div>
        <div className="brief-block">
          <span className="brief-icon brief-icon-why">
            <BulbIcon size={16} />
          </span>
          <div>
            <h3>Why it matters</h3>
            <p>{m.why}</p>
          </div>
        </div>
        <div className="brief-block">
          <span className="brief-icon brief-icon-done">
            <TickCircleIcon size={16} />
          </span>
          <div>
            <h3>Done when</h3>
            <p>{m.doneCriteria}</p>
          </div>
        </div>
        {m.suggestedMinutes ? (
          <p className="meta" style={{ marginBottom: 0 }}>
            <ClockIcon size={15} /> About {m.suggestedMinutes} minutes.
          </p>
        ) : null}
      </section>

      {state.submission?.status === "rejected" && state.submission.rejectReason ? (
        <section className="card card-error">
          <p>
            <strong>This was sent back.</strong>
          </p>
          <p>{state.submission.rejectReason}</p>
          <p className="muted" style={{ marginBottom: 0 }}>
            You can send it once more.
          </p>
        </section>
      ) : null}

      {submitted ? (
        <section className="card card-accent">
          <div className="verdict">
            <span className="verdict-icon verdict-right">
              <TickIcon size={18} />
            </span>
            <strong>Evidence sent</strong>
          </div>
          <p className="muted">
            A person may check this, or it is confirmed by the deadline. Either
            way it is labelled, so nobody claims it was reviewed when it was not.
          </p>
          <a className="btn btn-primary" href={backHref}>
            Back to today
          </a>
        </section>
      ) : (
        <section className="card card-flat evidence-card">
          <div className="evidence-head">
            <h2>Your evidence</h2>
          </div>

          {needsPhoto || m.evidenceType === "photo_optional" ? (
            <>
              {/* The icon used to be decoration, so tapping it did nothing. The
                  whole tile is now a label bound to the file input, which works
                  on touch and by keyboard. */}
              <label className="photo-drop" htmlFor="photo">
                <span className="photo-drop-icon" aria-hidden="true">
                  <CameraIcon size={26} />
                </span>
                <span className="photo-drop-text">
                  <strong>
                    {uploading
                      ? "Uploading…"
                      : photoPath
                        ? "Photo attached"
                        : "Add a photo"}
                  </strong>
                  <span className="photo-drop-sub">
                    {uploading
                      ? "Removing location data, then saving"
                      : photoPath
                        ? "Location data removed"
                        : needsPhoto
                          ? "Required for this mission"
                          : "Optional for this mission"}
                  </span>
                </span>
                <span className="photo-drop-action">
                  {uploading ? "" : photoPath ? "Change" : "Choose"}
                </span>
              </label>
              <input
                id="photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadPhoto(file);
                }}
              />
              {uploadError ? (
                <p className="card-error" role="alert" style={{ padding: 12 }}>
                  <span className="cross" aria-hidden="true">
                    ✕
                  </span>{" "}
                  {uploadError}
                </p>
              ) : null}
              <p className="fine-print" style={{ marginTop: 0, marginBottom: 12 }}>
                Photos are stored privately and shown only through a link that
                expires in five minutes. Location data and camera details are
                removed before saving.
              </p>
            </>
          ) : null}

          <label htmlFor="caption" style={{ fontWeight: 750, color: "var(--navy)" }}>
            What you did
          </label>
          <textarea
            id="caption"
            rows={5}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Say what you checked and what you found."
          />
          <p className="char-count">
            {caption.trim().length} of {m.captionMinChars} characters minimum.
          </p>

          {errors.length > 0 ? (
            <div className="card-error" role="alert" style={{ padding: 12 }}>
              {errors.map((e) => (
                <p key={e} style={{ margin: 0 }}>
                  {e}
                </p>
              ))}
            </div>
          ) : null}

          <button
            type="button"
            className="btn-gradient"
            onClick={() => void submit()}
            disabled={busy}
          >
            {busy ? "Sending…" : "Send evidence"} <ArrowInlineIcon size={18} />
          </button>
        </section>
      )}
    </main>
  );
}
