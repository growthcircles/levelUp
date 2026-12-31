import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { USE_CASE_ART, USE_CASE_TILES } from "./usecase-catalogue.ts";

describe("use case catalogue: four use cases, all built", () => {
  it("shows the four example courses in order", () => {
    assert.deepEqual(
      USE_CASE_TILES.map((t) => t.name),
      [
        "Essentials of Merchandising",
        "Warehouse Safety & PPE",
        "Hospitality Onboarding",
        "Pharma Sales Launch",
      ],
    );
  });

  it("shows the four LevelUp badges in order", () => {
    assert.deepEqual(
      USE_CASE_TILES.map((t) => t.badge),
      ["LevelUp Forward", "LevelUp Rewind", "LevelUp Onboard", "LevelUp Sprint"],
    );
  });

  it("has all four use cases openable: Forward, Rewind, Onboard and Sprint", () => {
    const ready = USE_CASE_TILES.filter((t) => t.status === "ready");
    assert.equal(ready.length, 4);
    assert.deepEqual(
      ready.map((t) => t.name),
      [
        "Essentials of Merchandising",
        "Warehouse Safety & PPE",
        "Hospitality Onboarding",
        "Pharma Sales Launch",
      ],
    );
  });

  it("gives every use case a stable, unique key", () => {
    const keys = USE_CASE_TILES.map((t) => t.key);
    assert.equal(new Set(keys).size, keys.length);
  });

  it("gives every badge distinct artwork and hue", () => {
    for (const tile of USE_CASE_TILES) {
      const look = USE_CASE_ART[tile.badge];
      assert.ok(look, `missing art for ${tile.badge}`);
      assert.ok(look.art.startsWith("/usecase/"));
      assert.ok(Number.isFinite(look.hue));
    }
    const hues = USE_CASE_TILES.map((t) => USE_CASE_ART[t.badge].hue);
    assert.equal(new Set(hues).size, hues.length);
    const arts = USE_CASE_TILES.map((t) => USE_CASE_ART[t.badge].art);
    assert.equal(new Set(arts).size, arts.length);
  });
});
