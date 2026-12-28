import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  DEMO_COURSE_NAME,
  isDemoCourse,
  selectDemoCourses,
} from "./demo-course.ts";

describe("demo course: one course is shown", () => {
  it("matches the configured demo course by name", () => {
    assert.equal(isDemoCourse(DEMO_COURSE_NAME), true);
  });

  it("matches a shelf or merchandising course however it is named", () => {
    assert.equal(isDemoCourse("Shelf Ready: FMCG Merchandisers"), true);
    assert.equal(isDemoCourse("Merchandising Essentials"), true);
  });

  it("does not match the soft skills courses the seed also creates", () => {
    assert.equal(isDemoCourse("Emotional Intelligence at Work"), false);
    assert.equal(isDemoCourse("Communication That Lands"), false);
    assert.equal(isDemoCourse("Giving Feedback Well"), false);
  });

  it("narrows a full enrolment list to the single demo course", () => {
    const shown = selectDemoCourses([
      { programmeName: "Emotional Intelligence at Work" },
      { programmeName: "Shelf Standards" },
      { programmeName: "Communication That Lands" },
      { programmeName: "Giving Feedback Well" },
    ]);
    assert.deepEqual(
      shown.map((c) => c.programmeName),
      ["Shelf Standards"],
    );
  });

  it("returns nothing when the learner is on no demo course", () => {
    const shown = selectDemoCourses([
      { programmeName: "Emotional Intelligence at Work" },
    ]);
    assert.equal(shown.length, 0);
  });
});
