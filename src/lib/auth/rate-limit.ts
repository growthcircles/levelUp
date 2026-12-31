import "server-only";

import { gatesEnforced } from "../config/instance.ts";
import {
  rateLimit as coreRateLimit,
  resetRateLimits,
  LIMITS,
  type RateLimitResult,
} from "./rate-limit-core.ts";

/**
 * Rate limiting, 8.5.1 and AC-59.
 *
 * The logic and the documented limits live in rate-limit-core.ts, which is free
 * of the server guard so the numbers can be tested against the specification.
 * This file exists only to stop the limiter being imported into a client bundle,
 * and to lift the limits in the demo instance: the demo never rate-limits, so a
 * presenter can click as fast as they like. Production enforces the limits.
 */

export { resetRateLimits, LIMITS };
export type { RateLimitResult };

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now(),
): RateLimitResult {
  if (!gatesEnforced()) {
    return { allowed: true, remaining: limit, resetAt: now + windowMs };
  }
  return coreRateLimit(key, limit, windowMs, now);
}