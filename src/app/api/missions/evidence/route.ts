import { NextResponse } from "next/server";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import {
  checkUpload,
  evidencePath,
  extensionFor,
  EVIDENCE_BUCKET,
} from "../../../../lib/evidence/policy.ts";
import { stripJpegMetadata } from "../../../../lib/evidence/strip-exif.ts";

/**
 * Upload evidence, 8.3.2 to 8.3.4.
 *
 * The order matters and is deliberate:
 *
 *   1. identify the learner, so a path can never be chosen by the client
 *   2. check type and size before reading the body into memory
 *   3. strip EXIF, GPS and comments
 *   4. upload the cleaned bytes to the private bucket
 *
 * The client never supplies a path. It receives one back and passes it to the
 * submit route, so a learner cannot point a submission at another learner's file.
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
  let stripped: string[] = [];
  let cleaned: Uint8Array<ArrayBuffer> = new Uint8Array(original);

  if (file.type === "image/jpeg") {
    const result = stripJpegMetadata(original);
    if (!result.parsed) {
      return NextResponse.json(
        { error: "That photo could not be read. Try taking it again." },
        { status: 400 },
      );
    }
    // Copy into a fresh buffer so the bytes are ArrayBuffer backed.
    cleaned = new Uint8Array(result.bytes);
    stripped = result.removed;
  }

  const payload = cleaned;

  // A submission id is generated here so the path exists before the submit call.
  const submissionId = crypto.randomUUID();
  const path = evidencePath({
    learnerId: learner.learnerId,
    enrolmentId: form.get("enrolmentId")?.toString() || "unassigned",
    submissionId,
    extension,
  });

  const service = createServiceClient();
  // A Blob keeps the bytes opaque to the storage client and avoids the
  // Uint8Array buffer-type mismatch that a plain typed array produces here.
  const body = new Blob([payload as BlobPart], { type: file.type });

  const { error } = await service.storage
    .from(EVIDENCE_BUCKET)
    .upload(path, body, {
      contentType: file.type,
      cacheControl: "0",
      upsert: false,
    });

  if (error) {
    console.error("evidence upload failed", error.message);
    return NextResponse.json(
      { error: "The photo could not be saved. Try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    path,
    bytes: payload.length,
    stripped,
  });
}

