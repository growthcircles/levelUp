import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  demoHomeTiles,
  homeTiles,
  productionHomeTiles,
} from "./home-tiles.ts";
import type { LearnerCourses } from "../services/learner-courses.ts";

function coursesWith(
  cards: Array<{
    programmeId: string;
    programmeName: string;
    started: boolean;
    dayOfProgramme: number;
    programmeWorkingDays: number;
    mode: "forward" | "rewind";
  }>,
): LearnerCourses {
  return {
    displayName: "Ahmed Al Rashid",
    firstName: "Ahmed",
    storeName: null,
    courses: cards.map((card) => ({
      ...card,
      description: "",
      DailyChallengeDoneToday: false,
      openMission: null,
      windowStart: null,
      cohortWindowEnd: null,
    })),
  };
}

const MERCH = {
  programmeId: "p-merch",
  programmeName: "Essentials of Merchandising",
  started: true,
  dayOfProgramme: 2,
  programmeWorkingDays: 10,
  mode: "forward" as const,
};

describe("home tiles: demo instance", () => {
  it("shows the four use cases; ready ones link to their course", () => {
    const tiles = demoHomeTiles(coursesWith([MERCH]));
    assert.equal(tiles.length, 4);
    assert.deepEqual(
      tiles.map((t) => t.badge),
      ["LevelUp Forward", "LevelUp Rewind", "LevelUp Onboard", "LevelUp Sprint"],
    );
    assert.equal(tiles[0]?.href, "/courses/p-merch");
    assert.equal(tiles[0]?.progress, 20);
    assert.equal(tiles[0]?.resume, "Day 2 · Continue where you left off");
    assert.equal(tiles[0]?.hue, 6);
    assert.equal(tiles[0]?.art, "/usecase/forward.jpeg");
    assert.equal(tiles[1]?.art, "/usecase/rewind.jpeg");
    assert.equal(tiles[1]?.href, "/home");
    // All four use cases are built now, so the Onboard tile links as well.
    assert.equal(tiles[2]?.href, "/home");
    assert.equal(tiles[3]?.href, "/home");
  });

  it("keeps the Forward tile clickable back to home when not enrolled", () => {
    const tiles = demoHomeTiles(null);
    assert.equal(tiles[0]?.href, "/home");
    assert.equal(tiles[0]?.progress, 0);
    assert.equal(tiles[0]?.resume, null);
  });
});

describe("home tiles: production instance", () => {
  it("lists the learner's enrolled courses with their mode badge", () => {
    const tiles = productionHomeTiles(
      coursesWith([
        MERCH,
        {
          programmeId: "p-safety",
          programmeName: "Warehouse Safety & PPE",
          started: false,
          dayOfProgramme: 1,
          programmeWorkingDays: 20,
          mode: "rewind",
        },
      ]),
    );

    assert.equal(tiles.length, 2);
    assert.deepEqual(tiles[0], {
      key: "p-merch",
      badge: "LevelUp Forward",
      name: "Essentials of Merchandising",
      href: "/courses/p-merch",
      progress: 20,
      resume: "Day 2 · Continue where you left off",
      hue: 6,
      art: "/usecase/forward.jpeg",
    });
    assert.deepEqual(tiles[1], {
      key: "p-safety",
      badge: "LevelUp Rewind",
      name: "Warehouse Safety & PPE",
      href: "/courses/p-safety",
      progress: 0,
      resume: null,
      hue: 183,
      art: "/usecase/rewind.jpeg",
    });
  });

  it("returns no tiles when the learner has no courses", () => {
    assert.deepEqual(productionHomeTiles(null), []);
    assert.deepEqual(productionHomeTiles(coursesWith([])), []);
  });

  it("switches on the instance flag", () => {
    assert.equal(homeTiles(true, coursesWith([MERCH])).length, 4);
    assert.equal(homeTiles(false, coursesWith([MERCH])).length, 1);
  });
});
