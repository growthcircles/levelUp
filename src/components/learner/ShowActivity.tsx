"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { CSSProperties } from "react";

import { USE_CASE_ART, type UseCaseBadge } from "@/lib/content/usecase-catalogue.ts";

interface ShowActivityView {
  id: string;
  title: string;
  instructions: string;
  checklist: string[] | null;
}

type Response = "yes" | "no" | "na";

const RESPONSE_OPTIONS: Array<{ value: Response; label: string }> = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "na", label: "Not applicable" },
];

/**
 * The SHOW activity, spec section 6.
 *
 * A required four-item checklist (the first three must be Yes, the fourth may
 * be Not applicable), an optional note (max 250 characters) and one photo with
 * preview, replace and remove before sending.
 */
export function ShowActivity({
  courseId,
  activity,
  alreadySubmitted,
  mode,
  badge,
}: {
  courseId: string;
  activity: ShowActivityView | null;
  alreadySubmitted: boolean;
  /** LevelUp Forward or Rewind mode: fallback for the landing-card hue. */
  mode?: "forward" | "rewind";
  /** The course's use case (Forward / Rewind / Onboard / Sprint): picks the hue. */
  badge?: UseCaseBadge;
}) {
  const { hue } =
    USE_CASE_ART[badge ?? (mode === "rewind" ? "LevelUp Rewind" : "LevelUp Forward")];
  const artStyle = { "--tile-hue": String(hue) } as unknown as CSSProperties;
  const items = activity?.checklist ?? [];
  const [responses, setResponses] = useState<Array<Response | null>>(() =>
    items.map(() => null),
  );
  const [note, setNote] = useState("");
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(alreadySubmitted);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const setResponse = (index: number, value: Response) => {
    setResponses((prev) => prev.map((r, i) => (i === index ? value : r)));
  };

  const uploadPhoto = async (file: File) => {
    setUploadError(null);
    setUploading(true);
    setPhotoPath(null);
    setPreview(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/missions/evidence", { method: "POST", body: form });
      const data = (await res.json()) as { ok?: boolean; path?: string; error?: string };
      if (!res.ok || !data.ok || !data.path) {
        setUploadError(data.error ?? "That photo could not be uploaded. Try again.");
        return;
      }
      setPhotoPath(data.path);
      setPreview(URL.createObjectURL(file));
    } catch {
      setUploadError("No connection. The photo was not uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = () => {
    setPhotoPath(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const checklistValid =
    items.length > 0 &&
    responses.every((r, i) => (i < 3 ? r === "yes" : r === "yes" || r === "na"));

  const submit = async () => {
    if (!activity) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/activities/show", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: activity.id,
          checklist: items.map((item, i) => ({ item, response: responses[i] })),
          note,
          photoPath,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save. Try again.");
        return;
      }
      setDone(true);
    } catch {
      setError("No connection. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!activity) {
    return (
      <section className="card welcome-card has-art" style={artStyle}>
        <p className="eyebrow">SHOW</p>
        <h1>No SHOW activity for this course</h1>
        <Link className="btn-gradient" href={`/courses/${courseId}`}>
          Back to the course
        </Link>
      </section>
    );
  }

  if (done) {
    return (
      <section className="card welcome-card has-art" style={artStyle}>
        <p className="eyebrow">SHOW complete</p>
        <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 10 }}>Thank you</h1>
        <p className="muted">Your SHOW evidence has been saved.</p>
        <Link className="btn-gradient" href={`/courses/${courseId}`}>
          Back to the course
        </Link>
      </section>
    );
  }

  return (
    <section className="card welcome-card has-art" style={artStyle}>
      <p className="eyebrow">SHOW</p>
      <h1 style={{ fontSize: "var(--text-2xl)", marginBottom: 10 }}>{activity.title}</h1>
      <p className="muted" style={{ marginBottom: 16 }}>{activity.instructions}</p>

      <h2 style={{ fontSize: "var(--text-lg)" }}>Checklist</h2>
      {items.map((item, index) => (
        <div key={item} style={{ marginBottom: 12 }}>
          <p style={{ marginBottom: 6 }}>{item}</p>
          <div role="group" aria-label={item} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {RESPONSE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={responses[index] === option.value ? "opt-card is-chosen" : "opt-card"}
                style={{ padding: "8px 12px" }}
                onClick={() => setResponse(index, option.value)}
                aria-pressed={responses[index] === option.value}
              >
                <span className="opt-text">{option.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="fine-print">
        The first three checks must be Yes. The last can be Not applicable if there was no difference to report.
      </p>

      <label htmlFor="show-note" style={{ fontWeight: 750 }}>
        Anything to add? (optional)
      </label>
      <textarea
        id="show-note"
        rows={3}
        maxLength={250}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="A short note (optional)"
      />
      <p className="char-count">{note.trim().length} of 250 characters maximum.</p>

      <h2 style={{ fontSize: "var(--text-lg)" }}>Photo</h2>
      {preview ? (
        <img
          src={preview}
          alt="Selected photo preview"
          style={{ maxWidth: "100%", borderRadius: 12, marginBottom: 10 }}
        />
      ) : null}
      <label className="photo-drop" htmlFor="show-photo">
        <span className="photo-drop-text">
          <strong>
            {uploading ? "Uploading…" : photoPath ? "Photo attached" : "Add a photo"}
          </strong>
          <span className="photo-drop-sub">
            {uploading
              ? "Removing location data, then saving"
              : photoPath
                ? "Location data removed"
                : "JPEG, PNG or WebP. One photo."}
          </span>
        </span>
        <span className="photo-drop-action">
          {uploading ? "" : photoPath ? "Change" : "Choose"}
        </span>
      </label>
      <input
        id="show-photo"
        ref={fileRef}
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
      {photoPath ? (
        <button type="button" className="btn btn-secondary" onClick={removePhoto} style={{ marginTop: 8 }}>
          Remove photo
        </button>
      ) : null}
      {uploadError ? (
        <p className="card-error" role="alert" style={{ padding: 12 }}>
          {uploadError}
        </p>
      ) : null}

      {error ? (
        <p className="card-error" role="alert" style={{ padding: 12 }}>
          {error}
        </p>
      ) : null}

      <button
        type="button"
        className="btn-gradient"
        onClick={() => void submit()}
        disabled={busy || uploading || !photoPath || !checklistValid}
      >
        {busy ? "Sending…" : "Send"}
      </button>
      <p style={{ marginTop: 10 }}>
        <Link href={`/courses/${courseId}`}>Back to the course</Link>
      </p>
    </section>
  );
}
