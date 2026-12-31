import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { scenariosForCourse } from "./scenarios.ts";

const COURSES = [
  "Essentials of Merchandising",
  "Warehouse Safety & PPE",
  "Hospitality Onboarding",
  "Pharma Sales Launch",
];

describe("scenario bank: one per demo course", () => {
  it("has a bank for every demo course", () => {
    for (const name of COURSES) {
      assert.ok(
        scenariosForCourse(name).length >= 4,
        `too few scenarios for ${name}`,
      );
    }
  });

  it("has unique scenario keys across all courses", () => {
    const ids = COURSES.flatMap((name) =>
      scenariosForCourse(name).map((scenario) => scenario.id),
    );
    assert.equal(new Set(ids).size, ids.length);
  });

  it("gives each scenario at least three options and a valid answer", () => {
    for (const name of COURSES) {
      for (const scenario of scenariosForCourse(name)) {
        assert.ok(scenario.prompt.length > 20, `short prompt: ${scenario.id}`);
        assert.ok(scenario.options.length >= 3, `too few options: ${scenario.id}`);
        assert.ok(
          scenario.correct >= 0 && scenario.correct < scenario.options.length,
          `bad answer index: ${scenario.id}`,
        );
        assert.ok(scenario.feedback.length > 20, `short feedback: ${scenario.id}`);
        assert.equal(
          new Set(scenario.options).size,
          scenario.options.length,
          `duplicate options: ${scenario.id}`,
        );
      }
    }
  });

  it("returns an empty bank for a course without scenarios", () => {
    assert.deepEqual(scenariosForCourse("Something Else"), []);
    assert.deepEqual(scenariosForCourse(null), []);
    assert.deepEqual(scenariosForCourse(undefined), []);
  });

  it("matches the course name regardless of case or padding", () => {
    assert.equal(
      scenariosForCourse("  hospitality onboarding ").length,
      scenariosForCourse("Hospitality Onboarding").length,
    );
  });
});
