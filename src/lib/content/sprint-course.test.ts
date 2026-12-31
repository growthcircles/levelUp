import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  isSprintCourse,
  SPRINT_COURSE_NAME,
  topicImageFor,
} from "./sprint-course.ts";

describe("sprint course: image-only topic screens", () => {
  it("matches the Sprint course by name", () => {
    assert.equal(isSprintCourse(SPRINT_COURSE_NAME), true);
    assert.equal(isSprintCourse("pharma sales launch"), true);
    assert.equal(isSprintCourse("Essentials of Merchandising"), false);
    assert.equal(isSprintCourse(undefined), false);
  });

  it("gives each of the four topics its own image and explanation", () => {
    for (const name of [
      "Meet Relivon Rapid 650",
      "Packs & Variants",
      "Displaying & Merchandising",
      "Competitors & Pricing",
    ]) {
      const img = topicImageFor(name);
      assert.ok(img, `missing image for ${name}`);
      assert.ok(img.src.startsWith("/sprint/"));
      assert.ok(img.alt.length > 0);
      assert.ok(img.explanation.length >= 3, `thin explanation for ${name}`);
    }
  });

  it("returns null for a topic without an illustration", () => {
    assert.equal(topicImageFor("Protecting Our Shelf Space"), null);
    assert.equal(topicImageFor(undefined), null);
  });
});
