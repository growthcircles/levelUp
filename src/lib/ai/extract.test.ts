/**
 * Extraction, tested against a real deck rather than a fixture.
 *
 * The point of using a real PDF is that tidyText and the viability check exist
 * because of how real PDFs behave: soft wraps, repeated spaces, and pages that look
 * populated but extract to nothing because they are images.
 */

import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import {
  EXTRACTION_LIMITS,
  detectKind,
  extractDocument,
  tidyText,
} from "./extract.ts";

const REAL_PDF =
  "C:\\Users\\skv05\\OneDrive\\Documents\\OneDrive Nadeem\\OneDrive\\Nadeems Gameplan Folder\\Ed app\\EdApp Overview.pptx.pdf";

describe("extraction: kind detection", () => {
  it("recognises pdf, docx and text by mime or extension", () => {
    assert.equal(detectKind("application/pdf", "a.pdf"), "pdf");
    assert.equal(detectKind("", "A.PDF"), "pdf");
    assert.equal(
      detectKind(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "a",
      ),
      "docx",
    );
    assert.equal(detectKind("", "notes.md"), "text");
    assert.equal(detectKind("text/plain", "a.txt"), "text");
  });

  it("refuses an unknown format instead of guessing", () => {
    assert.equal(detectKind("image/png", "scan.png"), "unknown");
    assert.equal(detectKind("", "deck.pptx"), "unknown");
  });
});

describe("extraction: tidying", () => {
  it("collapses soft wraps and repeated spaces", () => {
    const raw = "Stock   is\nrotated\n\n\nso the oldest   goes first.\r\n";
    assert.equal(tidyText(raw), "Stock is\nrotated\n\nso the oldest goes first.");
  });

  it("keeps paragraph breaks, which carry structure", () => {
    const raw = "First para.\n\nSecond para.";
    assert.equal(tidyText(raw).split("\n\n").length, 2);
  });
});

describe("extraction: refusals are explicit", () => {
  it("refuses a file over the size cap", async () => {
    const big = new Uint8Array(EXTRACTION_LIMITS.maxBytes + 1);
    const result = await extractDocument(big, "application/pdf", "big.pdf");
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.reason, /larger than/);
  });

  it("refuses a format it cannot read", async () => {
    const result = await extractDocument(
      new TextEncoder().encode("hello"),
      "image/png",
      "scan.png",
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.reason, /Only PDF, Word and plain text/);
  });

  it("refuses a file with almost no text, rather than returning nothing", async () => {
    const result = await extractDocument(
      new TextEncoder().encode("too short"),
      "text/plain",
      "a.txt",
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.reason, /almost no readable text/);
  });
});

describe("extraction: a real PDF", () => {
  it("reads a 32 page deck and finds its words", async (t) => {
    if (!existsSync(REAL_PDF)) {
      t.skip("the reference deck is not on this machine");
      return;
    }

    const bytes = await readFile(REAL_PDF);
    const result = await extractDocument(
      bytes,
      "application/pdf",
      "EdApp Overview.pptx.pdf",
    );

    assert.equal(result.ok, true, result.ok ? "" : result.reason);
    if (!result.ok) return;

    assert.equal(result.document.pageCount, 32, "page count is reported");
    assert.ok(result.document.charCount > 4000, "the words were found");
    assert.equal(result.document.truncated, false);
    assert.match(result.document.text, /microlearning/i);
    assert.match(result.document.text, /spaced repetition/i);
    // The tidy step must have removed the double spaces PDF extraction produces.
    assert.doesNotMatch(result.document.text, / {3,}/);
  });
});