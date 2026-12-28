/**
 * Rate limiting core, 8.5.1 and AC-59.
 *
 * Kept free of `server-only` so it can be tested directly. The server guard lives
 * in rate-limit.ts, which re-exports this.
 *
 * This is a fixed-window in-memory limiter. It is correct for a single instance
 * and for tests, and it is honest about its limit: behind more than one server
 * instance the counts are per instance, so a deployment with multiple nodes needs
 * a shared store. That is recorded rather than hidden.
 */

interface Window {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Window>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now(),
): RateLimitResult {
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    const fresh: Window = { count: 1, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return { allowed: true, remaining: limit - 1, resetAt: fresh.resetAt };
  }

  if (existing.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: limit - existing.count,
    resetAt: existing.resetAt,
  };
}

/** Test helper. Never called from application code. */
export function resetRateLimits(): void {
  buckets.clear();
}

/** The limits from 8.5.1, in one place so the routes cannot drift apart. */
export const LIMITS = {
  /** Claims and logins, per number and hour (AC-59). */
  loginPerNumber: { limit: 20, windowMs: 60 * 60 * 1000 },
  /** Per IP, so spraying across many numbers is capped (AC-76). */
  loginPerIp: { limit: 60, windowMs: 60 * 60 * 1000 },
  /** DailyChallenge serving, per learner. */
  servePerLearner: { limit: 30, windowMs: 60 * 60 * 1000 },
  /** Answer submission, per learner. */
  answerPerLearner: { limit: 200, windowMs: 60 * 60 * 1000 },
} as const;
