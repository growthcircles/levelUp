/**
 * Rate limiting, 8.5.1, AC-59 and AC-76.
 *
 * Two limits exist because one is not enough. A per-number limit stops guessing
 * one person's password. A per-IP limit stops the same attacker spreading the
 * guesses across many numbers, which a per-number limit alone would allow.
 *
 * The limiter is in-memory and per instance. These tests hold it to the numbers
 * the design document states, so the routes cannot quietly drift.
 */

import { strict as assert } from "node:assert";
import { beforeEach, describe, it } from "node:test";

import { LIMITS, rateLimit, resetRateLimits } from "./rate-limit-core.ts";

beforeEach(() => resetRateLimits());

describe("rate limit: per identity (AC-59)", () => {
  it("allows exactly 20 attempts on one number in an hour", () => {
    const windowMs = LIMITS.loginPerNumber.windowMs;
    const now = 1_000_000_000_000;
    const key = "login:+966500000001";

    for (let i = 1; i <= 20; i += 1) {
      const result = rateLimit(key, LIMITS.loginPerNumber.limit, windowMs, now);
      assert.equal(result.allowed, true, `attempt ${i} should be allowed`);
    }
  });

  it("refuses the 21st attempt on the same number", () => {
    const windowMs = LIMITS.loginPerNumber.windowMs;
    const now = 1_000_000_000_000;
    const key = "login:+966500000001";

    for (let i = 1; i <= 20; i += 1) {
      rateLimit(key, LIMITS.loginPerNumber.limit, windowMs, now);
    }

    const twentyFirst = rateLimit(key, LIMITS.loginPerNumber.limit, windowMs, now);
    assert.equal(twentyFirst.allowed, false, "the 21st attempt must be refused");
    assert.equal(twentyFirst.remaining, 0);
  });

  it("resets once the window has passed", () => {
    const windowMs = LIMITS.loginPerNumber.windowMs;
    const start = 1_000_000_000_000;
    const key = "login:+966500000002";

    for (let i = 1; i <= 20; i += 1) {
      rateLimit(key, LIMITS.loginPerNumber.limit, windowMs, start);
    }
    assert.equal(
      rateLimit(key, LIMITS.loginPerNumber.limit, windowMs, start).allowed,
      false,
    );

    const afterWindow = start + windowMs + 1;
    const fresh = rateLimit(key, LIMITS.loginPerNumber.limit, windowMs, afterWindow);
    assert.equal(fresh.allowed, true, "a new hour starts a new allowance");
  });

  it("keeps separate counts for separate numbers", () => {
    const windowMs = LIMITS.loginPerNumber.windowMs;
    const now = 1_000_000_000_000;

    for (let i = 1; i <= 20; i += 1) {
      rateLimit("login:+966500000003", LIMITS.loginPerNumber.limit, windowMs, now);
    }
    // One exhausted number must not block a different learner.
    const other = rateLimit(
      "login:+966500000004",
      LIMITS.loginPerNumber.limit,
      windowMs,
      now,
    );
    assert.equal(other.allowed, true);
  });
});

describe("rate limit: per IP (AC-76)", () => {
  it("refuses the 61st attempt from one IP across 61 different numbers", () => {
    const windowMs = LIMITS.loginPerIp.windowMs;
    const now = 1_000_000_000_000;
    const ipKey = "login-ip:203.0.113.7";

    // Each number is new, so only the IP limit can stop this.
    for (let i = 1; i <= 60; i += 1) {
      const byNumber = rateLimit(
        `login:+96650000${String(i).padStart(4, "0")}`,
        LIMITS.loginPerNumber.limit,
        LIMITS.loginPerNumber.windowMs,
        now,
      );
      const byIp = rateLimit(ipKey, LIMITS.loginPerIp.limit, windowMs, now);
      assert.equal(byNumber.allowed, true, `number ${i} is fresh`);
      assert.equal(byIp.allowed, true, `IP attempt ${i} should be allowed`);
    }

    const sixtyFirst = rateLimit(ipKey, LIMITS.loginPerIp.limit, windowMs, now);
    assert.equal(sixtyFirst.allowed, false, "the 61st attempt from the IP is refused");
  });

  it("spraying across many numbers is capped even with fresh numbers", () => {
    const windowMs = LIMITS.loginPerIp.windowMs;
    const now = 1_000_000_000_000;
    const ipKey = "login-ip:198.51.100.9";

    rateLimit(ipKey, LIMITS.loginPerIp.limit, windowMs, now - windowMs * 0); // start window
    for (let i = 1; i < 60; i += 1) {
      rateLimit(ipKey, LIMITS.loginPerIp.limit, windowMs, now);
    }
    const blocked = rateLimit(ipKey, LIMITS.loginPerIp.limit, windowMs, now);
    assert.equal(blocked.allowed, false);
  });

  it("a different IP is unaffected by an exhausted one", () => {
    const windowMs = LIMITS.loginPerIp.windowMs;
    const now = 1_000_000_000_000;
    for (let i = 1; i <= 61; i += 1) {
      rateLimit("login-ip:203.0.113.7", LIMITS.loginPerIp.limit, windowMs, now);
    }
    const other = rateLimit(
      "login-ip:203.0.113.8",
      LIMITS.loginPerIp.limit,
      windowMs,
      now,
    );
    assert.equal(other.allowed, true);
  });
});

describe("rate limit: the documented numbers match the specification (8.5.1)", () => {
  it("uses 20 per number per hour", () => {
    assert.equal(LIMITS.loginPerNumber.limit, 20);
    assert.equal(LIMITS.loginPerNumber.windowMs, 60 * 60 * 1000);
  });

  it("uses 60 per IP per hour", () => {
    assert.equal(LIMITS.loginPerIp.limit, 60);
    assert.equal(LIMITS.loginPerIp.windowMs, 60 * 60 * 1000);
  });
});
