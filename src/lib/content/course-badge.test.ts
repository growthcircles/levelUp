import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { courseUseCaseBadge } from "./course-badge.ts";

describe("course use-case badge: picks the landing-card colour source", () => {
  it("maps the named courses to the right use case", () => {
    assert.equal(
      courseUseCaseBadge({ programmeName: "Hospitality Onboarding" }),
      "LevelUp Onboard",
    );
    assert.equal(
      courseUseCaseBadge({ programmeName: "Pharma Sales Launch" }),
      "LevelUp Sprint",
    );
    assert.equal(
      courseUseCaseBadge({ programmeName: "Essentials of Merchandising" }),
      "LevelUp Forward",
    );
  });

  it("recognises Onboard even when its cohort mode is forward", () => {
    assert.equal(
      courseUseCaseBadge({ programmeName: "Hospitality Onboarding", mode: "forward" }),
      "LevelUp Onboard",
    );
  });

  it("maps a reinforcement cohort to LevelUp Rewind", () => {
    assert.equal(
      courseUseCaseBadge({ programmeName: "Warehouse Safety & PPE", mode: "rewind" }),
      "LevelUp Rewind",
    );
  });

  it("falls back to LevelUp Forward for a missing or plain forward course", () => {
    assert.equal(courseUseCaseBadge(null), "LevelUp Forward");
    assert.equal(courseUseCaseBadge(undefined), "LevelUp Forward");
    assert.equal(
      courseUseCaseBadge({ programmeName: "Anything Else", mode: "forward" }),
      "LevelUp Forward",
    );
  });
});
