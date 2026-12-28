/**
 * EXIF and metadata stripping, 8.3.4 and AC-45.
 *
 * A photo taken on a phone carries GPS coordinates, a device serial, and often a
 * timestamp. Evidence is uploaded by a frontline worker who is not thinking about
 * that, so the server removes it rather than asking them to.
 *
 * This works on the JPEG container rather than re-encoding the image. Re-encoding
 * needs an image library and would degrade the photo; dropping the metadata
 * segments leaves the pixels byte for byte identical.
 *
 * What is removed:
 *   APP1  EXIF and XMP, which is where GPS and device data live
 *   APP13 Photoshop IRB, which can carry IPTC location and author
 *   COM   free text comments
 *
 * What is kept:
 *   APP0  JFIF header
 *   APP2  ICC colour profile, harmless and needed for correct colour
 *   everything from the start of scan onwards, untouched
 */

export interface StripResult {
  /** The cleaned bytes, or the original when there was nothing to remove. */
  bytes: Uint8Array;
  /** Segments removed, for the audit log. */
  removed: string[];
  /** False when the input was not a JPEG we could parse. */
  parsed: boolean;
}

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;

/** Markers with no length field: they stand alone. */
function isStandalone(marker: number): boolean {
  return marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9);
}

function markerName(marker: number): string {
  switch (marker) {
    case 0xe1:
      return "APP1 (EXIF/XMP)";
    case 0xed:
      return "APP13 (IPTC)";
    case 0xfe:
      return "COM (comment)";
    default:
      return `APP${marker - 0xe0}`;
  }
}

/** True when this segment carries metadata that must not be stored. */
function isMetadata(marker: number): boolean {
  if (marker === 0xfe) return true; // COM
  if (marker === 0xe1) return true; // APP1, EXIF and XMP
  if (marker === 0xed) return true; // APP13, IPTC
  return false;
}

/**
 * Remove metadata segments from a JPEG.
 *
 * Returns `parsed: false` and the original bytes when the input does not start
 * with a JPEG start of image marker, so a non-JPEG upload is handled by the
 * caller's own type check rather than being silently corrupted here.
 */
export function stripJpegMetadata(input: Uint8Array): StripResult {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== SOI) {
    return { bytes: input, removed: [], parsed: false };
  }

  const chunks: Uint8Array[] = [];
  const removed: string[] = [];

  // Keep the start of image marker.
  chunks.push(input.subarray(0, 2));

  let offset = 2;
  while (offset < input.length) {
    // A marker must begin with 0xFF. If it does not, the stream is not what it
    // claims, so stop rewriting and return the original untouched.
    if (input[offset] !== 0xff) {
      return { bytes: input, removed: [], parsed: false };
    }

    // Skip any fill bytes between markers.
    let markerOffset = offset;
    while (markerOffset < input.length && input[markerOffset] === 0xff) {
      markerOffset += 1;
    }
    const marker = input[markerOffset];
    if (marker === undefined) break;

    // Start of scan: everything from here is image data, so copy the rest.
    if (marker === SOS) {
      chunks.push(input.subarray(offset));
      return { bytes: concat(chunks), removed, parsed: true };
    }

    if (isStandalone(marker)) {
      chunks.push(input.subarray(offset, markerOffset + 1));
      offset = markerOffset + 1;
      continue;
    }

    const lengthHigh = input[markerOffset + 1];
    const lengthLow = input[markerOffset + 2];
    if (lengthHigh === undefined || lengthLow === undefined) {
      return { bytes: input, removed: [], parsed: false };
    }
    const segmentLength = (lengthHigh << 8) | lengthLow;
    if (segmentLength < 2) {
      return { bytes: input, removed: [], parsed: false };
    }

    const segmentEnd = markerOffset + 1 + segmentLength;
    if (segmentEnd > input.length) {
      return { bytes: input, removed: [], parsed: false };
    }

    if (isMetadata(marker)) {
      removed.push(markerName(marker));
    } else {
      chunks.push(input.subarray(offset, segmentEnd));
    }

    offset = segmentEnd;
  }

  // No end of image marker found. Rather than return a truncated file, refuse.
  return { bytes: input, removed: [], parsed: false };
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }

  // Ensure the end of image marker is present exactly once.
  if (out.length >= 2) {
    const last = out.length - 1;
    if (out[last - 1] !== 0xff || out[last] !== EOI) {
      const withEoi = new Uint8Array(out.length + 2);
      withEoi.set(out, 0);
      withEoi[last + 1] = 0xff;
      withEoi[last + 2] = EOI;
      return withEoi;
    }
  }

  return out;
}

/**
 * Does this buffer still contain an EXIF payload?
 *
 * Used by the upload path as a second check after stripping, so a malformed file
 * that slipped past the segment walk cannot be stored with metadata intact.
 */
export function containsExif(input: Uint8Array): boolean {
  // "Exif\0\0" at the start of an APP1 payload.
  const needle = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  const limit = Math.min(input.length - needle.length, 65_536);
  for (let i = 0; i < limit; i += 1) {
    let hit = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (input[i + j] !== needle[j]) {
        hit = false;
        break;
      }
    }
    if (hit) return true;
  }
  return false;
}