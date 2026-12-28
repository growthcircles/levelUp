"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { CameraIcon } from "../ui/Icons.tsx";

/**
 * Profile photo.
 *
 * The signed URL arrives from the server, so there is no client fetch on mount
 * and no flash of a missing photo. A chosen image is uploaded, EXIF is stripped
 * server side, and the page refreshes so the new signed URL replaces the old one.
 */
export function ProfilePhoto({
  fullName,
  displayName,
  maskedMobile,
  photoUrl,
}: {
  fullName: string;
  displayName: string | null;
  maskedMobile: string;
  photoUrl: string | null;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initials = fullName
    .split(" ")
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  function choose() {
    inputRef.current?.click();
  }

  async function uploadPhoto(file: File) {
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/profile/photo", {
        method: "POST",
        body: form,
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "That photo could not be uploaded. Try again.");
        return;
      }
      // Refresh so the server mints a signed URL for the new photo.
      router.refresh();
    } catch {
      setError("No connection. The photo was not uploaded.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <div className="photo-block">
        <button
          type="button"
          className="photo-avatar"
          onClick={choose}
          aria-label="Change your profile photo"
          disabled={uploading}
        >
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt="" className="photo-img" />
          ) : (
            <span className="photo-initials" aria-hidden="true">
              {initials}
            </span>
          )}
          <span className="photo-badge" aria-hidden="true">
            <CameraIcon size={15} />
          </span>
        </button>

        <div className="photo-meta">
          <strong>{fullName}</strong>
          <span className="profile-sub">
            {displayName ? `Shown as ${displayName}` : maskedMobile}
          </span>
          <button
            type="button"
            className="photo-change"
            onClick={choose}
            disabled={uploading}
          >
            {uploading ? "Uploading…" : photoUrl ? "Change photo" : "Add photo"}
          </button>
        </div>

        <input
          ref={inputRef}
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
      </div>

      {error ? (
        <p className="card-error" role="alert" style={{ padding: 10, marginTop: 10 }}>
          {error}
        </p>
      ) : null}
    </>
  );
}