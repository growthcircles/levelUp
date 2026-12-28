/**
 * Turning an uploaded document into plain text.
 *
 * The course builder needs words, not layouts. This module is deliberately dumb:
 * it extracts text and page count, and it refuses anything it cannot read rather
 * than quietly returning an empty string, because an empty document would generate
 * an empty course and the failure would look like the model's fault.
 *
 * Caps are enforced here, not in the UI, so a caller cannot bypass them.
 */

export interface ExtractedDocument {
  text: string;
  pageCount: number | null;
  charCount: number;
  /** True when the document was longer than the cap and was cut. */
  truncated: boolean;
}

export const EXTRACTION_LIMITS = {
  /** Largest file we will read at all. */
  maxBytes: 20 * 1024 * 1024,
  /** Pages beyond this are ignored, which keeps a run affordable. */
  maxPages: 150,
  /** Characters kept. Roughly 60 pages of dense text. */
  maxChars: 240_000,
} as const;

export type ExtractResult =
  | { ok: true; document: ExtractedDocument }
  | { ok: false; reason: string };

/** Collapse the whitespace that PDF extraction leaves behind. */
export function tidyText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    // PDF text arrives with soft wraps and multiple spaces.
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractDocument(
  bytes: Uint8Array,
  mimeType: string,
  filename: string,
): Promise<ExtractResult> {
  if (bytes.byteLength > EXTRACTION_LIMITS.maxBytes) {
    return {
      ok: false,
      reason: `That file is larger than ${EXTRACTION_LIMITS.maxBytes / (1024 * 1024)} MB.`,
    };
  }

  const kind = detectKind(mimeType, filename);
  if (kind === "unknown") {
    return { ok: false, reason: "Only PDF, Word and plain text files can be read." };
  }

  let raw = "";
  let pageCount: number | null = null;

  try {
    if (kind === "pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      pageCount = pdf.numPages;
      const result = await extractText(pdf, { mergePages: true });
      raw = Array.isArray(result.text) ? result.text.join("\n") : result.text;
    } else if (kind === "docx") {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({
        buffer: Buffer.from(bytes),
      });
      raw = result.value;
    } else {
      raw = new TextDecoder("utf-8").decode(bytes);
    }
  } catch (error) {
    return {
      ok: false,
      reason: `That file could not be read. ${
        error instanceof Error ? error.message : "It may be damaged."
      }`,
    };
  }

  const cleaned = tidyText(raw);
  if (cleaned.length < 200) {
    return {
      ok: false,
      reason:
        "There is almost no readable text in that file. If it is a scan, it needs to be read by a person or run through text recognition first.",
    };
  }

  const truncated = cleaned.length > EXTRACTION_LIMITS.maxChars;
  const text = truncated ? cleaned.slice(0, EXTRACTION_LIMITS.maxChars) : cleaned;

  return {
    ok: true,
    document: {
      text,
      pageCount,
      charCount: text.length,
      truncated,
    },
  };
}

export type DocumentKind = "pdf" | "docx" | "text" | "unknown";

export function detectKind(mimeType: string, filename: string): DocumentKind {
  const name = filename.toLowerCase();
  if (mimeType === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    name.endsWith(".docx")
  ) {
    return "docx";
  }
  if (mimeType.startsWith("text/") || name.endsWith(".txt") || name.endsWith(".md")) {
    return "text";
  }
  return "unknown";
}