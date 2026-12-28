/**
 * Evidence retention helpers, 8.3.2, 8.3.3 and AC-45.
 *
 * Evidence is private. Nothing is served by public URL, and the only way to read
 * a photo is a signed URL that dies quickly. These functions hold the rules so
 * the upload route and the review screen cannot disagree about them.
 */

/**
 * Signed URL lifetime in seconds, 8.3.3.
 *
 * Long enough to load a photo on a slow connection, short enough that a link
 * copied out of a review screen is useless by the time it is shared. The number
 * is asserted in tests so it cannot drift.
 */
export const SIGNED_URL_SECONDS = 300;

/** The bucket evidence lives in. Private, no public read. */
export const EVIDENCE_BUCKET = "evidence";

/** Largest upload accepted, in bytes. A phone photo is a few megabytes. */
export const MAX_EVIDENCE_BYTES = 15 * 1024 * 1024;

/** Types accepted. HEIC is deliberately absent: browsers cannot display it. */
export const ALLOWED_EVIDENCE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/**
 * Object path for a submission.
 *
 * Organised by learner and enrolment so a deletion request can be satisfied by
 * removing one prefix, and so no path ever contains a name or a phone number.
 */
export function evidencePath(args: {
  learnerId: string;
  enrolmentId: string;
  submissionId: string;
  extension: "jpg" | "png" | "webp";
}): string {
  return `learners/${args.learnerId}/enrolments/${args.enrolmentId}/${args.submissionId}.${args.extension}`;
}

/** Extension for an accepted type, so the stored name matches the bytes. */
export function extensionFor(
  contentType: string,
): "jpg" | "png" | "webp" | null {
  switch (contentType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return null;
  }
}

export interface UploadCheck {
  ok: boolean;
  reason?: string;
}

/** Reject a file before reading it, so a large upload is refused cheaply. */
export function checkUpload(input: {
  contentType: string;
  byteLength: number;
}): UploadCheck {
  const extension = extensionFor(input.contentType);
  if (!extension) {
    return {
      ok: false,
      reason: "Use a JPEG, PNG or WebP photo.",
    };
  }
  if (input.byteLength <= 0) {
    return { ok: false, reason: "That file is empty." };
  }
  if (input.byteLength > MAX_EVIDENCE_BYTES) {
    return {
      ok: false,
      reason: `That photo is larger than ${Math.round(
        MAX_EVIDENCE_BYTES / (1024 * 1024),
      )} MB. Take it again at a smaller size.`,
    };
  }
  return { ok: true };
}