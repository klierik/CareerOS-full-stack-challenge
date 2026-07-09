import { describe, it, expect } from "vitest";
import { createInMemoryRateLimiter } from "./in-memory-rate-limiter";
import { RateLimitError } from "../domain/errors";

describe("createInMemoryRateLimiter", () => {
  it("allows up to capacity, then throws", () => {
    const rl = createInMemoryRateLimiter({ capacity: 3, windowMs: 60_000 });
    rl.check("ip");
    rl.check("ip");
    rl.check("ip");
    expect(() => rl.check("ip")).toThrow(RateLimitError);
  });

  it("tracks keys independently", () => {
    const rl = createInMemoryRateLimiter({ capacity: 1, windowMs: 60_000 });
    rl.check("a");
    rl.check("b");
    expect(() => rl.check("a")).toThrow(RateLimitError);
  });

  it("refills over the window", () => {
    let t = 0;
    const rl = createInMemoryRateLimiter({
      capacity: 2,
      windowMs: 1000,
      now: () => t,
    });
    rl.check("ip");
    rl.check("ip");
    expect(() => rl.check("ip")).toThrow(RateLimitError);
    t = 1000; // full window elapsed → fully refilled
    rl.check("ip");
    rl.check("ip");
    expect(() => rl.check("ip")).toThrow(RateLimitError);
  });
});
