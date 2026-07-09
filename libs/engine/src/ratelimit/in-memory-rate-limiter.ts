import type { RateLimiter } from "../ports/rate-limiter";
import { RateLimitError } from "../domain/errors";

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export function createInMemoryRateLimiter(opts: {
  capacity: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter {
  const { capacity, windowMs } = opts;
  const now = opts.now ?? (() => Date.now());
  const refillPerMs = capacity / windowMs;
  const buckets = new Map<string, Bucket>();

  return {
    check(key: string): void {
      const t = now();
      const bucket = buckets.get(key) ?? { tokens: capacity, updatedAt: t };
      const elapsed = t - bucket.updatedAt;
      bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerMs);
      bucket.updatedAt = t;

      if (bucket.tokens < 1) {
        buckets.set(key, bucket);
        throw new RateLimitError();
      }
      bucket.tokens -= 1;
      buckets.set(key, bucket);
    },
  };
}
