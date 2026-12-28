import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { DEMO_COURSES } from "./demo-catalogue.ts";

describe("demo catalogue: four courses, one built", () => {
  it("shows the four named courses in order", () => {
    assert.deepEqual(
      DEMO_COURSES.map((c) => c.name),
      [
        "Essentials of Merchandising",
        "Essentials of Van Sales",
        "Essentials of B2B Sales",
        "Essentials of Marketing",
      ],
    );
  });

  it("has exactly two openable courses: merchandising and b2b-sales", () => {
    const ready = DEMO_COURSES.filter((c) => c.status === "ready");
    assert.equal(ready.length, 2);
    const names = ready.map((c) => c.name).sort();
    assert.deepEqual(names, ["Essentials of B2B Sales", "Essentials of Merchandising"]);
  });

  it("gives every course a stable, unique key", () => {
    const keys = DEMO_COURSES.map((c) => c.key);
    assert.equal(new Set(keys).size, keys.length);
  });
});
