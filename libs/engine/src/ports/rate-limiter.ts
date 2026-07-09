export interface RateLimiter {
  /** Consume one unit for `key`. Throws RateLimitError when the limit is exceeded. */
  check(key: string): void;
}
