/**
 * The generation pipeline, without a network.
 *
 * A fake generator lets the whole path be tested: prompt, mapping, validation,
 * citation check, and refusal. The point is that the rules are enforced here, not
 * by the model being well behaved.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  buildCourse,
  mapQuestion,
  quoteAppearsInSource,
  type GenerateText,
  type RawQuestion,
} from "./course-builder.ts";

const SOURCE = [
  "Stock rotation means the oldest stock is sold first.",
  "On the shelf, older stock goes to the front and newer stock goes behind it.",
  "Check the date code on every case and never put new stock in front of old stock.",
  "A planogram is the layout drawing that shows where each product belongs.",
].join(" ");

const GOOD_SINGLE: RawQuestion = {
  type: "single_choice",
  stem: "Where does newer stock go?",
  explanation: "Rotation keeps older stock at the front so it sells first.",
  teachback: "Think about which stock reaches the customer first.",
  difficulty: 1,
  quote: "older stock goes to the front and newer stock goes behind it",
  page: 2,
  options: [
    { text: "Behind the older stock", correct: true },
    { text: "In front of the older stock" },
    { text: "On the top shelf" },
  ],
};

function fakeGenerate(questions: RawQuestion[]): GenerateText {
  let call = 0;
  return async () => {
    call += 1;
    if (call === 1) {
      return {
        ok: true,
        data: {
          topics: [
            {
              title: "Rotate stock",
              summary: "Put the oldest stock at the front.",
              quote: "older stock goes to the front",
            },
          ],
        },
        promptTokens: 100,
        outputTokens: 20,
      };
    }
    return { ok: true, data: { questions }, promptTokens: 200, outputTokens: 80 };
  };
}

describe("citation: the anti hallucination guard", () => {
  it("accepts a quote that appears in the source", () => {
    assert.equal(
      quoteAppearsInSource("older stock goes to the front", SOURCE),
      true,
    );
  });

  it("is forgiving about punctuation and spacing", () => {
    assert.equal(
      quoteAppearsInSource("Older stock goes to the front,", SOURCE),
      true,
    );
  });

  it("refuses a quote that is not in the source", () => {
    assert.equal(
      quoteAppearsInSource("stock must be rotated every Tuesday morning", SOURCE),
      false,
    );
  });

  it("refuses a quote too short to prove anything", () => {
    assert.equal(quoteAppearsInSource("stock", SOURCE), false);
  });
});

describe("mapping: the model's flat output becomes a typed question", () => {
  it("maps a single choice question and keeps its citation", () => {
    const mapped = mapQuestion(GOOD_SINGLE);
    assert.ok(!("error" in mapped), "should map");
    if ("error" in mapped) return;
    assert.equal(mapped.type, "single_choice");
    // The correct text is preserved after rotation, wherever it now sits.
    const index = (mapped.answer as { correctIndex: number }).correctIndex;
    const options = (mapped.body as { options: string[] }).options;
    assert.equal(options[index], "Behind the older stock");
    assert.equal(mapped.citation.page, 2);
  });

  it("does not leave the correct answer at position zero for every question", () => {
    // Models mark the correct option first almost every time. Mapping must
    // scatter it, or the bank teaches "pick A" (29 of the first 35 generated
    // questions had the answer at index 0).
    const stems = [
      "Where does newer stock go?",
      "Why does rotation matter?",
      "What should you check first?",
      "How often must dates be checked?",
      "Which stock sells first?",
      "When should new stock go behind?",
      "What goes at the front of the shelf?",
      "How do you handle a wrong price label?",
      "What is checked before restocking?",
      "Where do you put the newest cases?",
    ];
    const positions = new Set<number>();
    for (const stem of stems) {
      const mapped = mapQuestion({ ...GOOD_SINGLE, stem });
      assert.ok(!("error" in mapped), `should map: ${stem}`);
      if ("error" in mapped) continue;
      const index = (mapped.answer as { correctIndex: number }).correctIndex;
      const options = (mapped.body as { options: string[] }).options;
      assert.equal(options[index], "Behind the older stock", "correct text preserved");
      positions.add(index);
    }
    assert.ok(positions.size > 1, `positions should vary, got only ${[...positions]}`);
  });

  it("refuses a question whose marked answer does not grade as correct", () => {
    // No option is marked correct, so correctIndex is -1.
    const broken: RawQuestion = {
      ...GOOD_SINGLE,
      options: [{ text: "Behind" }, { text: "In front" }],
    };
    const mapped = mapQuestion(broken);
    assert.ok("error" in mapped, "must refuse");
  });

  it("refuses a question with no explanation", () => {
    const mapped = mapQuestion({ ...GOOD_SINGLE, explanation: "ok" });
    assert.ok("error" in mapped);
  });

  it("refuses a multi choice with only one correct option", () => {
    const mapped = mapQuestion({
      ...GOOD_SINGLE,
      type: "multi_choice",
      options: [
        { text: "Rotate stock", correct: true },
        { text: "Ignore dates" },
      ],
    });
    assert.ok("error" in mapped);
  });

  it("maps ordering and fill the blank", () => {
    const ordering = mapQuestion({
      ...GOOD_SINGLE,
      type: "ordering",
      items: ["Check dates", "Move old stock", "Add new stock"],
      order: [0, 1, 2],
      options: undefined,
    });
    assert.ok(!("error" in ordering));

    const blank = mapQuestion({
      ...GOOD_SINGLE,
      type: "fill_blank",
      prompt: "The {{1}} stock goes to the {{2}}.",
      blanks: [{ accepted: ["oldest"] }, { accepted: ["front"] }],
      options: undefined,
    });
    assert.ok(!("error" in blank));
  });
});

describe("build: the whole pipeline", () => {
  it("produces reviewable items from a document", async () => {
    const result = await buildCourse({
      sourceText: SOURCE,
      programmeName: "Shelf basics",
      topicCount: 1,
      questionsPerTopic: 1,
      types: ["single_choice"],
      generate: fakeGenerate([GOOD_SINGLE]),
    });

    assert.equal(result.ok, true, result.failure);
    assert.equal(result.topics.length, 1);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]!.topicTitle, "Rotate stock");
    assert.ok(result.promptTokens > 0, "usage is reported");
  });

  it("drops a question whose quote is not in the document", async () => {
    const invented: RawQuestion = {
      ...GOOD_SINGLE,
      quote: "stock must be rotated every Tuesday morning before opening",
    };
    const result = await buildCourse({
      sourceText: SOURCE,
      programmeName: "Shelf basics",
      topicCount: 1,
      questionsPerTopic: 1,
      types: ["single_choice"],
      generate: fakeGenerate([invented]),
    });

    assert.equal(result.ok, false);
    assert.equal(result.items.length, 0);
    assert.match(result.rejected[0]!.reason, /not in the document/);
  });

  it("keeps the good items when one is bad", async () => {
    const result = await buildCourse({
      sourceText: SOURCE,
      programmeName: "Shelf basics",
      topicCount: 1,
      questionsPerTopic: 2,
      types: ["single_choice"],
      generate: fakeGenerate([
        GOOD_SINGLE,
        { ...GOOD_SINGLE, quote: "a claim with no support in the document at all" },
      ]),
    });

    assert.equal(result.items.length, 1);
    assert.equal(result.rejected.length, 1);
    assert.equal(result.ok, true);
  });

  it("reports a model failure instead of returning an empty course", async () => {
    const failing: GenerateText = async () => ({
      ok: false,
      reason: "The model refused the request (400).",
    });
    const result = await buildCourse({
      sourceText: SOURCE,
      programmeName: "Shelf basics",
      topicCount: 3,
      questionsPerTopic: 4,
      types: ["single_choice"],
      generate: failing,
    });

    assert.equal(result.ok, false);
    assert.match(result.failure ?? "", /refused/);
  });

  it("refuses when the model finds no topics", async () => {
    const empty: GenerateText = async () => ({
      ok: true,
      data: { topics: [] },
      promptTokens: 1,
      outputTokens: 1,
    });
    const result = await buildCourse({
      sourceText: SOURCE,
      programmeName: "Shelf basics",
      topicCount: 3,
      questionsPerTopic: 4,
      types: ["single_choice"],
      generate: empty,
    });
    assert.equal(result.ok, false);
    assert.match(result.failure ?? "", /did not find any topics/);
  });
});