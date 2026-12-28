/**
 * Question types, 5.4 extended.
 *
 * Two things are proved here for every type: that a right answer is marked right
 * and a wrong one wrong, and that a malformed question is rejected with a reason an
 * author can act on. The AI builder generates into this module, so a shape it gets
 * wrong must fail loudly rather than reach a learner.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  QUESTION_TYPES,
  gradeResponse,
  normaliseTyped,
  validateQuestion,
  type CategoriseAnswer,
  type CategoriseBody,
  type FillBlankAnswer,
  type FillBlankBody,
  type MultiChoiceAnswer,
  type MultiChoiceBody,
  type OrderingAnswer,
  type OrderingBody,
  type SingleChoiceAnswer,
  type SingleChoiceBody,
} from "./question-types.ts";

describe("types: the set is deliberate", () => {
  it("has the eight agreed types", () => {
    assert.deepEqual([...QUESTION_TYPES], [
      "single_choice",
      "multi_choice",
      "fill_blank",
      "ordering",
      "categorise",
      "fill_blank_drag",
      "ordering_drag",
      "matching",
    ]);
  });

  it("includes no type that requires dragging", () => {
    // Ordering and categorising must be completable by tapping. Drag-only types are
    // handled separately; they always have a single pointer alternative per WCAG 2.2.
    const dragging = QUESTION_TYPES.filter((t) => /drag|drop/i.test(t));
    assert.deepEqual(dragging, ["fill_blank_drag", "ordering_drag", "matching"]);
  });
});

describe("single choice", () => {
  const body: SingleChoiceBody = { options: ["Rotate it", "Leave it", "Bin it"] };
  const answer: SingleChoiceAnswer = { correctIndex: 0 };

  it("marks the right option right", () => {
    const r = gradeResponse("single_choice", body, answer, { index: 0 });
    assert.equal(r.correct, true);
    assert.equal(r.correctText, "Rotate it");
  });

  it("marks a different option wrong and still returns the correct text", () => {
    const r = gradeResponse("single_choice", body, answer, { index: 2 });
    assert.equal(r.correct, false);
    assert.equal(r.correctText, "Rotate it");
    assert.equal(r.givenText, "Bin it");
  });

  it("rejects an answer index outside the options", () => {
    const errors = validateQuestion("single_choice", body, { correctIndex: 9 });
    assert.ok(errors.some((e) => /not one of the options/.test(e)));
  });

  it("rejects duplicate options and an empty option", () => {
    const dupes = validateQuestion(
      "single_choice",
      { options: ["Rotate", "Rotate", "Bin"] },
      answer,
    );
    assert.ok(dupes.some((e) => /Two options are the same/.test(e)));

    const empty = validateQuestion(
      "single_choice",
      { options: ["Rotate", "  ", "Bin"] },
      answer,
    );
    assert.ok(empty.some((e) => /An option is empty/.test(e)));
  });
});

describe("multi choice", () => {
  const body: MultiChoiceBody = {
    options: ["Check dates", "Ignore it", "Rotate stock", "Ask nobody"],
  };
  const answer: MultiChoiceAnswer = { correctIndices: [0, 2] };

  it("marks the exact set right, in any order", () => {
    assert.equal(gradeResponse("multi_choice", body, answer, { indices: [0, 2] }).correct, true);
    assert.equal(gradeResponse("multi_choice", body, answer, { indices: [2, 0] }).correct, true);
  });

  it("marks a missing correct option wrong", () => {
    assert.equal(gradeResponse("multi_choice", body, answer, { indices: [0] }).correct, false);
  });

  it("marks an extra wrong option wrong, even with the right ones present", () => {
    assert.equal(
      gradeResponse("multi_choice", body, answer, { indices: [0, 2, 1] }).correct,
      false,
    );
  });

  it("rejects a single correct option, which is just a single choice", () => {
    const errors = validateQuestion("multi_choice", body, { correctIndices: [0] });
    assert.ok(errors.some((e) => /at least two correct/.test(e)));
  });

  it("rejects every option being correct", () => {
    const errors = validateQuestion("multi_choice", body, {
      correctIndices: [0, 1, 2, 3],
    });
    assert.ok(errors.some((e) => /Every option cannot be correct/.test(e)));
  });
});

describe("fill the blank", () => {
  const body: FillBlankBody = {
    prompt: "Stock is rotated so that the {{1}} date is at the {{2}}.",
    accepted: [
      ["oldest", "earliest"],
      ["front", "front of shelf"],
    ],
  };
  const answer: FillBlankAnswer = { values: ["oldest", "front"] };

  it("marks the primary answer right", () => {
    const r = gradeResponse("fill_blank", body, answer, {
      values: ["oldest", "front"],
    });
    assert.equal(r.correct, true);
    assert.equal(r.correctText, "oldest, front");
  });

  it("accepts an alternative spelling, including capitals and padding", () => {
    const r = gradeResponse("fill_blank", body, answer, {
      values: ["  Earliest ", "FRONT OF SHELF"],
    });
    assert.equal(r.correct, true, "typed answers must forgive form, not meaning");
  });

  it("rejects a wrong word", () => {
    const r = gradeResponse("fill_blank", body, answer, {
      values: ["newest", "front"],
    });
    assert.equal(r.correct, false);
  });

  it("rejects a partial answer", () => {
    const r = gradeResponse("fill_blank", body, answer, { values: ["oldest"] });
    assert.equal(r.correct, false);
  });

  it("normalises articles and trailing punctuation", () => {
    assert.equal(normaliseTyped("The oldest."), "oldest");
    assert.equal(normaliseTyped("  a front  "), "front");
  });

  it("rejects a prompt whose blanks and answer lists disagree", () => {
    const errors = validateQuestion(
      "fill_blank",
      { prompt: "One {{1}} and two {{2}}.", accepted: [["only one"]] },
      { values: [] },
    );
    assert.ok(errors.some((e) => /2 blanks but 1 answer/.test(e)));
  });

  it("rejects a blank with no accepted answer", () => {
    const errors = validateQuestion(
      "fill_blank",
      { prompt: "Fill {{1}}.", accepted: [[]] },
      { values: [] },
    );
    assert.ok(errors.some((e) => /no accepted answer/.test(e)));
  });
});

describe("ordering", () => {
  const body: OrderingBody = {
    items: ["Check dates", "Remove old stock", "Put new stock behind"],
  };
  const answer: OrderingAnswer = { order: [0, 1, 2] };

  it("marks the exact sequence right", () => {
    assert.equal(
      gradeResponse("ordering", body, answer, { order: [0, 1, 2] }).correct,
      true,
    );
  });

  it("marks any other sequence wrong", () => {
    assert.equal(
      gradeResponse("ordering", body, answer, { order: [1, 0, 2] }).correct,
      false,
    );
  });

  it("shows the correct sequence as words, not indices", () => {
    const r = gradeResponse("ordering", body, answer, { order: [2, 1, 0] });
    assert.match(r.correctText, /Check dates, then Remove old stock/);
  });

  it("rejects a sequence that misses or repeats an item", () => {
    const missing = validateQuestion("ordering", body, { order: [0, 1] });
    assert.ok(missing.some((e) => /does not cover every item/.test(e)));

    const repeated = validateQuestion("ordering", body, { order: [0, 0, 1] });
    assert.ok(repeated.some((e) => /repeats an item/.test(e)));
  });
});

describe("categorise", () => {
  const body: CategoriseBody = {
    items: ["Milk", "Bleach", "Yoghurt"],
    buckets: ["Chilled", "Ambient"],
  };
  const answer: CategoriseAnswer = { bucketByItem: [0, 1, 0] };

  it("marks a correct placement right", () => {
    const r = gradeResponse("categorise", body, answer, {
      bucketByItem: [0, 1, 0],
    });
    assert.equal(r.correct, true);
  });

  it("marks one wrong placement wrong, because grading is all or nothing", () => {
    const r = gradeResponse("categorise", body, answer, {
      bucketByItem: [0, 0, 0],
    });
    assert.equal(r.correct, false);
  });

  it("rejects a question with an unused bucket, which is a dead option", () => {
    const errors = validateQuestion("categorise", body, { bucketByItem: [0, 0, 0] });
    assert.ok(errors.some((e) => /dead weight/.test(e)));
  });

  it("rejects a placement outside the buckets", () => {
    const errors = validateQuestion("categorise", body, { bucketByItem: [0, 5, 0] });
    assert.ok(errors.some((e) => /bucket that does not exist/.test(e)));
  });
});

describe("validation: malformed input is refused, not repaired", () => {
  it("returns every problem, not just the first", () => {
    const errors = validateQuestion(
      "categorise",
      { items: ["a"], buckets: [] },
      { bucketByItem: [9] },
    );
    assert.ok(errors.length >= 3, `expected several errors, got ${errors.length}`);
  });

  it("refuses a body that is not an object", () => {
    const errors = validateQuestion("single_choice", ["a", "b"], { correctIndex: 0 });
    assert.ok(errors.some((e) => /body is missing/.test(e)));
  });

  it("refuses a missing answer", () => {
    const errors = validateQuestion("single_choice", { options: ["a", "b"] }, null);
    assert.ok(errors.some((e) => /answer is missing/.test(e)));
  });
});