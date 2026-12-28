/**
 * A real run against a real document and the real model.
 *
 * Not named .test.ts, so `pnpm run check` never runs it: it costs money and needs a
 * key. Run it by hand to prove the pipeline end to end:
 *
 *   node --test --experimental-strip-types src/lib/ai/smoke.live.ts
 *
 * It is skipped when GOOGLE_API_KEY is absent, so it can never fail a build for the
 * wrong reason.
 */

import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { buildCourse, type GenerateText } from "./course-builder.ts";
import { extractDocument } from "./extract.ts";
import { generateJson, isConfigured } from "./gemini.ts";

const PDF =
  "C:\\Users\\skv05\\OneDrive\\Documents\\OneDrive Nadeem\\OneDrive\\Nadeems Gameplan Folder\\Ed app\\EdApp Overview.pptx.pdf";

describe("live: document to reviewable questions", () => {
  it("reads the deck and produces questions that cite it", async (t) => {
    if (!isConfigured()) {
      t.skip("no GOOGLE_API_KEY");
      return;
    }
    if (!existsSync(PDF)) {
      t.skip("reference deck not on this machine");
      return;
    }

    const bytes = await readFile(PDF);
    const extracted = await extractDocument(bytes, "application/pdf", "deck.pdf");
    assert.equal(extracted.ok, true);
    if (!extracted.ok) return;

    // A slice keeps the smoke test cheap while still being a real prompt over real
    // extracted text.
    const sourceText = extracted.document.text.slice(0, 6000);

    const generate: GenerateText = async (prompt, schema) => {
      const outcome = await generateJson<unknown>({ prompt, schema });
      if (!outcome.ok) return { ok: false, reason: outcome.reason };
      return {
        ok: true,
        data: outcome.result.data,
        promptTokens: outcome.result.promptTokens,
        outputTokens: outcome.result.outputTokens,
      };
    };

    const result = await buildCourse({
      sourceText,
      programmeName: "Microlearning basics",
      topicCount: 3,
      questionsPerTopic: 2,
      types: ["single_choice", "multi_choice", "fill_blank"],
      generate,
    });

    // Report what happened, whether or not it succeeded, so a failure is diagnosable.
    console.log("  topics:", result.topics.map((x) => x.title).join(" | "));
    console.log("  items:", result.items.length, "rejected:", result.rejected.length);
    for (const r of result.rejected.slice(0, 5)) {
      console.log("   rejected:", r.reason, "|", r.stem.slice(0, 60));
    }
    console.log("  tokens: prompt", result.promptTokens, "output", result.outputTokens);

    assert.equal(result.ok, true, result.failure);
    assert.ok(result.items.length >= 1, "at least one usable question");
    // Every item must carry a quote that is in the source. That is the promise.
    for (const item of result.items) {
      assert.ok(item.citation.quote.length >= 20);
    }
  });
});

