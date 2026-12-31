import { strict as assert } from "node:assert";
import { afterEach, describe, it } from "node:test";

import { gatesEnforced, isDemoInstance } from "./instance.ts";

describe("instance switch: APP_INSTANCE", () => {
  const original = process.env.APP_INSTANCE;

  afterEach(() => {
    if (original === undefined) delete process.env.APP_INSTANCE;
    else process.env.APP_INSTANCE = original;
  });

  it("is the demo instance only when APP_INSTANCE=demo", () => {
    process.env.APP_INSTANCE = "demo";
    assert.equal(isDemoInstance(), true);
  });

  it("treats unset or any other value as production", () => {
    delete process.env.APP_INSTANCE;
    assert.equal(isDemoInstance(), false);
    process.env.APP_INSTANCE = "production";
    assert.equal(isDemoInstance(), false);
  });

  it("enforces limits and gates everywhere except the demo instance", () => {
    process.env.APP_INSTANCE = "demo";
    assert.equal(gatesEnforced(), false);
    delete process.env.APP_INSTANCE;
    assert.equal(gatesEnforced(), true);
    process.env.APP_INSTANCE = "production";
    assert.equal(gatesEnforced(), true);
  });
});
