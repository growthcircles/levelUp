import { NextResponse } from "next/server";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import {
  EVIDENCE_BUCKET,
  checkUpload,
  extensionFor,
} from "../../../../lib/evidence/policy.ts";
import { stripJpegMetadata } from "../../../../lib/evidence/strip-exif.ts";

/** Where a learner's own photo lives. Keyed by their id, so no personal data. */
function photoPathFor(learnerId: string, extension: string): string {
  return `profile-photos/${learnerId}.${extension}`;
}

/**
 * Upload a profile photo, 8.3.2 to 8.3.4.
 *
 * Same rules as mission evidence: private bucket, signed URL serving, EXIF
 * stripped before storage. The path is derived from the learner id, so no name or
 * number ever reaches a filename, and a learner can only replace their own photo.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Malformed upload" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No photo was sent" }, { status: 400 });
  }

  const check = checkUpload({
    contentType: file.type,
    byteLength: file.size,
  });
  if (!check.ok) {
    return NextResponse.json({ error: check.reason }, { status: 400 });
  }

  const extension = extensionFor(file.type);
  if (!extension) {
    return NextResponse.json({ error: "Unsupported photo type" }, { status: 400 });
  }

  const original = new Uint8Array(await file.arrayBuffer());

  // A JPEG carries the metadata; PNG and WebP are stored as sent.
  let cleaned: Uint8Array<ArrayBuffer> = new Uint8Array(original);
  if (file.type === "image/jpeg") {
    const result = stripJpegMetadata(original);
    if (!result.parsed) {
      return NextResponse.json(
        { error: "That photo could not be read. Try taking it again." },
        { status: 400 },
      );
    }
    cleaned = new Uint8Array(result.bytes);
  }

  const path = photoPathFor(learner.learnerId, extension);
  const service = createServiceClient();

  const { error } = await service.storage
    .from(EVIDENCE_BUCKET)
    .upload(path, new Blob([cleaned as BlobPart], { type: file.type }), {
      contentType: file.type,
      cacheControl: "0",
      upsert: true,
    });

  if (error) {
    console.error("profile photo upload failed", error.message);
    return NextResponse.json(
      { error: "The photo could not be saved. Try again." },
      { status: 500 },
    );
  }

  // Record the path so the profile page can serve a signed URL next render.
  const { error: dbError } = await service
    .from("learners")
    .update({ photo_path: path })
    .eq("id", learner.learnerId);

  if (dbError) {
    console.error("profile photo path write failed", dbError.message);
    return NextResponse.json(
      { error: "The photo could not be saved. Try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, path });
}