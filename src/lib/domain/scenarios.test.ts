import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { scenarioDayLabel, scenarioSlotFor } from "./scenarios.ts";

const date = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("scenario schedule: twice a week per course", () => {
  it("opens the second slot on Thursday for a Sunday-start week", () => {
    const s = scenarioSlotFor(date("2026-12-31"), 7);
    assert.equal(s.slot, 1);
    assert.equal(s.weekStart.toISOString().slice(0, 10), "2026-12-27");
    assert.equal(s.nextSlotOn.toISOString().slice(0, 10), "2027-01-03");
  });

  it("opens the first slot on the week's first day and closes it on day four", () => {
    const sunday = scenarioSlotFor(date("2026-12-27"), 7);
    const wednesday = scenarioSlotFor(date("2026-12-30"), 7);
    const thursday = scenarioSlotFor(date("2026-12-31"), 7);
    assert.equal(sunday.slot, 0);
    assert.equal(wednesday.slot, 0);
    assert.equal(thursday.slot, 1);
    assert.equal(sunday.nextSlotOn.toISOString().slice(0, 10), "2026-12-31");
  });

  it("honours a Monday week start", () => {
    const s = scenarioSlotFor(date("2026-12-31"), 1);
    assert.equal(s.weekStart.toISOString().slice(0, 10), "2026-12-28");
    assert.equal(s.slot, 0);
    assert.equal(s.nextSlotOn.toISOString().slice(0, 10), "2027-01-01");
  });

  it("gives two distinct bank positions per week and advances each week", () => {
    const sunday = scenarioSlotFor(date("2026-12-27"), 7);
    const thursday = scenarioSlotFor(date("2026-12-31"), 7);
    const nextSunday = scenarioSlotFor(date("2027-01-03"), 7);
    assert.equal(thursday.bankIndex, sunday.bankIndex + 1);
    assert.equal(nextSunday.bankIndex, sunday.bankIndex + 2);
    assert.equal(nextSunday.weekIndex, sunday.weekIndex + 1);
  });

  it("formats the next slot date as a readable day", () => {
    assert.equal(scenarioDayLabel(date("2027-01-03")), "Sunday 3 January");
  });
});
