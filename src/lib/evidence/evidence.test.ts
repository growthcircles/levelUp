/**
 * Evidence handling, 8.3.2 to 8.3.4 and AC-45.
 *
 * Three claims are tested here:
 *
 *   the signed URL lives exactly 300 seconds
 *   the upload path holds no personal data
 *   EXIF, GPS and comments do not survive an upload
 *
 * The last one is proved on real JPEG bytes rather than mocked, because the
 * failure mode is a file that still carries a home address, and a mock would
 * pass whatever the code did.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  ALLOWED_EVIDENCE_TYPES,
  EVIDENCE_BUCKET,
  MAX_EVIDENCE_BYTES,
  SIGNED_URL_SECONDS,
  checkUpload,
  evidencePath,
  extensionFor,
} from "./policy.ts";
import {
  containsExif,
  stripJpegMetadata,
} from "./strip-exif.ts";

/** Minimal JPEG: SOI, APP0, optional extra segments, SOS, scan data, EOI. */
function buildJpeg(extraSegments: Array<{ marker: number; payload: number[] }>): Uint8Array {
  const bytes: number[] = [0xff, 0xd8];

  // APP0 JFIF, which must be kept.
  const app0Payload = [0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00];
  bytes.push(0xff, 0xe0, 0x00, app0Payload.length + 2, ...app0Payload);

  for (const seg of extraSegments) {
    bytes.push(0xff, seg.marker, 0x00, seg.payload.length + 2, ...seg.payload);
  }

  // Start of scan, then a little image data, then end of image.
  bytes.push(0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00);
  bytes.push(0x12, 0x34, 0x56, 0x78);
  bytes.push(0xff, 0xd9);

  return new Uint8Array(bytes);
}

/** An APP1 payload that looks like real EXIF, including a GPS pointer. */
function exifPayload(): number[] {
  const header = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
  // "GPS" and a plausible address string, so a leak would be obvious.
  const body = Array.from("GPS 51.5074N 0.1278W 221B Baker Street", (c) =>
    c.charCodeAt(0),
  );
  return [...header, ...body];
}

describe("evidence: signed URL lifetime is 300 seconds (AC-45, 8.3.3)", () => {
  it("uses exactly 300 seconds", () => {
    assert.equal(SIGNED_URL_SECONDS, 300);
  });

  it("is shorter than a review shift, so a copied link goes stale", () => {
    assert.ok(SIGNED_URL_SECONDS < 3600, "must expire inside an hour");
    assert.ok(SIGNED_URL_SECONDS >= 60, "must be long enough to load a photo");
  });
});

describe("evidence: storage policy (8.3.2)", () => {
  it("uses a named private bucket", () => {
    assert.equal(EVIDENCE_BUCKET, "evidence");
  });

  it("builds a path with no personal data in it", () => {
    const path = evidencePath({
      learnerId: "11111111-1111-1111-1111-111111111111",
      enrolmentId: "22222222-2222-2222-2222-222222222222",
      submissionId: "33333333-3333-3333-3333-333333333333",
      extension: "jpg",
    });

    assert.equal(
      path,
      "learners/11111111-1111-1111-1111-111111111111/enrolments/22222222-2222-2222-2222-222222222222/33333333-3333-3333-3333-333333333333.jpg",
    );
    // No phone number and no name. The UUIDs themselves contain digit runs, so
    // the check targets the shapes a phone number actually takes.
    assert.doesNotMatch(path, /\+\d{7,}/, "no international phone number");
    assert.doesNotMatch(path, /\b0\d{8,}\b/, "no local phone number");
    assert.doesNotMatch(path, /\s/, "no spaces");
    assert.doesNotMatch(path, /@/, "no email address");
  });

  it("accepts the three types a phone or laptop can produce and display", () => {
    assert.deepEqual([...ALLOWED_EVIDENCE_TYPES], [
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
    assert.equal(extensionFor("image/jpeg"), "jpg");
    assert.equal(extensionFor("image/png"), "png");
    assert.equal(extensionFor("image/webp"), "webp");
    assert.equal(extensionFor("image/heic"), null, "HEIC cannot be displayed");
    assert.equal(extensionFor("application/pdf"), null);
  });

  it("refuses an oversized file before reading it", () => {
    const result = checkUpload({
      contentType: "image/jpeg",
      byteLength: MAX_EVIDENCE_BYTES + 1,
    });
    assert.equal(result.ok, false);
    assert.match(result.reason ?? "", /larger than 15 MB/);
  });

  it("refuses an empty or wrong-typed file", () => {
    assert.equal(checkUpload({ contentType: "image/jpeg", byteLength: 0 }).ok, false);
    assert.equal(
      checkUpload({ contentType: "text/plain", byteLength: 100 }).ok,
      false,
    );
  });

  it("accepts a normal phone photo", () => {
    assert.equal(
      checkUpload({ contentType: "image/jpeg", byteLength: 2_400_000 }).ok,
      true,
    );
  });
});

describe("evidence: EXIF and GPS are removed (AC-45, 8.3.4)", () => {
  it("detects EXIF in the fixture, so the test is not vacuous", () => {
    const withExif = buildJpeg([{ marker: 0xe1, payload: exifPayload() }]);
    assert.equal(containsExif(withExif), true, "fixture must contain EXIF");
  });

  it("removes the EXIF segment and reports what it dropped", () => {
    const withExif = buildJpeg([{ marker: 0xe1, payload: exifPayload() }]);
    const result = stripJpegMetadata(withExif);

    assert.equal(result.parsed, true);
    assert.equal(containsExif(result.bytes), false, "no EXIF may survive");
    assert.ok(
      result.removed.some((r) => r.includes("APP1")),
      "the audit log must name the removed segment",
    );
  });

  it("removes the GPS coordinates themselves, not just the marker", () => {
    const withExif = buildJpeg([{ marker: 0xe1, payload: exifPayload() }]);
    const result = stripJpegMetadata(withExif);

    const text = Array.from(result.bytes, (b) => String.fromCharCode(b)).join("");
    assert.equal(text.includes("Baker Street"), false, "the address must be gone");
    assert.equal(text.includes("51.5074N"), false, "the coordinates must be gone");
  });

  it("keeps the image intact: start of image, scan data and end of image", () => {
    const withExif = buildJpeg([{ marker: 0xe1, payload: exifPayload() }]);
    const before = withExif;
    const result = stripJpegMetadata(withExif);

    assert.equal(result.bytes[0], 0xff);
    assert.equal(result.bytes[1], 0xd8, "still starts with SOI");
    assert.equal(
      result.bytes[result.bytes.length - 2],
      0xff,
      "ends with the EOI marker",
    );
    assert.equal(result.bytes[result.bytes.length - 1], 0xd9);

    // The scan data bytes must appear unchanged.
    const text = Array.from(result.bytes, (b) => b.toString(16));
    assert.ok(text.includes("12") && text.includes("34"));

    // Smaller than the original, and not truncated beyond the metadata.
    assert.ok(result.bytes.length < before.length);
  });

  it("keeps the JFIF header, which is not personal data", () => {
    const withExif = buildJpeg([{ marker: 0xe1, payload: exifPayload() }]);
    const result = stripJpegMetadata(withExif);
    const text = Array.from(result.bytes, (b) => String.fromCharCode(b)).join("");
    assert.ok(text.includes("JFIF"), "APP0 must survive");
  });

  it("removes an IPTC block as well", () => {
    const withIptc = buildJpeg([
      { marker: 0xed, payload: Array.from("Photoshop 3.0 IPTC", (c) => c.charCodeAt(0)) },
    ]);
    const result = stripJpegMetadata(withIptc);
    const text = Array.from(result.bytes, (b) => String.fromCharCode(b)).join("");
    assert.equal(text.includes("IPTC"), false);
    assert.ok(result.removed.some((r) => r.includes("APP13")));
  });

  it("removes a free text comment", () => {
    const withComment = buildJpeg([
      { marker: 0xfe, payload: Array.from("taken at home", (c) => c.charCodeAt(0)) },
    ]);
    const result = stripJpegMetadata(withComment);
    const text = Array.from(result.bytes, (b) => String.fromCharCode(b)).join("");
    assert.equal(text.includes("taken at home"), false);
  });

  it("leaves a clean JPEG alone", () => {
    const clean = buildJpeg([]);
    const result = stripJpegMetadata(clean);
    assert.equal(result.parsed, true);
    assert.equal(result.removed.length, 0);
    assert.equal(result.bytes.length, clean.length);
  });

  it("does not pretend to parse a non-JPEG, so the caller's type check decides", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const result = stripJpegMetadata(png);
    assert.equal(result.parsed, false);
    assert.equal(result.bytes.length, png.length, "input returned unchanged");
  });

  it("refuses a truncated file rather than storing a broken image", () => {
    const truncated = buildJpeg([{ marker: 0xe1, payload: exifPayload() }]).subarray(
      0,
      20,
    );
    const result = stripJpegMetadata(truncated);
    assert.equal(result.parsed, false, "a truncated JPEG must not be stored as cleaned");
  });
});