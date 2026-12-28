import "server-only";

/**
 * Rate limiting, 8.5.1 and AC-59.
 *
 * The logic and the documented limits live in rate-limit-core.ts, which is free
 * of the server guard so the numbers can be tested against the specification.
 * This file exists only to stop the limiter being imported into a client bundle.
 */

export {
  type RateLimitResult,
  rateLimit,
  resetRateLimits,
  LIMITS,
} from "./rate-limit-core.ts";