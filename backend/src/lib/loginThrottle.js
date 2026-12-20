/**
 * Slows down password guessing on a sign-in endpoint: after `maxFailures`
 * failed attempts for the same key (IP + email) within `windowMs`, further
 * attempts are refused until the window has passed. A successful sign-in
 * clears the key.
 *
 * In memory, per API process: enough for one server. Run several instances
 * behind a load balancer and this needs a shared store (e.g. Redis).
 */
export function createLoginThrottle({ maxFailures = 5, windowMs = 15 * 60 * 1000 } = {}) {
  /** key -> { count, resetAt } */
  const failures = new Map();

  function sweep(now) {
    for (const [key, entry] of failures) if (entry.resetAt <= now) failures.delete(key);
  }

  return {
    /** Milliseconds until `key` may try again, or 0 if it may try now. */
    retryAfterMs(key, now = Date.now()) {
      const entry = failures.get(key);
      if (!entry || entry.resetAt <= now) return 0;
      return entry.count >= maxFailures ? entry.resetAt - now : 0;
    },
    fail(key, now = Date.now()) {
      if (failures.size > 10_000) sweep(now);
      const entry = failures.get(key);
      if (!entry || entry.resetAt <= now) failures.set(key, { count: 1, resetAt: now + windowMs });
      else entry.count += 1;
    },
    succeed(key) {
      failures.delete(key);
    },
  };
}
