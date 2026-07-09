import { describe, it, expect, vi } from "vitest";
import { UrlShortenerService } from "./url-shortener";
import { InMemoryUrlRepository } from "../testing/in-memory-url-repository";
import { createInMemoryRateLimiter } from "../ratelimit/in-memory-rate-limiter";
import {
  CodeCollisionError,
  CodeNotFoundError,
  InvalidUrlError,
  RateLimitError,
  UrlConflictError,
} from "../domain/errors";
import type { CodeGenerator } from "../code/code-generator";
import type { UrlRepository } from "../ports/url-repository";
import type { ShortenedUrl } from "../domain/shortened-url";

function fixedGenerator(...codes: string[]): CodeGenerator {
  const queue = [...codes];
  return { generate: () => queue.shift() ?? "fallback" };
}

function build(overrides?: {
  codeGenerator?: CodeGenerator;
  capacity?: number;
  maxRetries?: number;
}) {
  const repo = new InMemoryUrlRepository();
  const rateLimiter = createInMemoryRateLimiter({
    capacity: overrides?.capacity ?? 100,
    windowMs: 60_000,
  });
  const service = new UrlShortenerService({
    repo,
    codeGenerator: overrides?.codeGenerator ?? fixedGenerator("code1"),
    rateLimiter,
    maxRetries: overrides?.maxRetries,
  });
  return { repo, service };
}

describe("UrlShortenerService.shorten", () => {
  it("creates a short url", async () => {
    const { service } = build();
    const result = await service.shorten({
      url: "https://example.com",
      clientKey: "ip",
    });
    expect(result.code).toBe("code1");
    expect(result.url).toBe("https://example.com");
    expect(result.reused).toBe(false);
  });

  it("is idempotent for the same url (dedup) and flags the reuse", async () => {
    const { service } = build({ codeGenerator: fixedGenerator("code1", "code2") });
    const first = await service.shorten({ url: "https://example.com", clientKey: "ip" });
    const second = await service.shorten({ url: "https://example.com", clientKey: "ip" });
    expect(second.code).toBe(first.code);
    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
  });

  it("rejects invalid urls", async () => {
    const { service } = build();
    await expect(service.shorten({ url: "javascript:alert(1)", clientKey: "ip" })).rejects.toThrow(
      InvalidUrlError,
    );
  });

  it("enforces the rate limit", async () => {
    const { service } = build({ capacity: 1 });
    await service.shorten({ url: "https://a.com", clientKey: "ip" });
    await expect(service.shorten({ url: "https://b.com", clientKey: "ip" })).rejects.toThrow(
      RateLimitError,
    );
  });

  it("enforces a global ceiling across different client keys", async () => {
    const repo = new InMemoryUrlRepository();
    const rateLimiter = createInMemoryRateLimiter({ capacity: 100, windowMs: 60_000 });
    const globalRateLimiter = createInMemoryRateLimiter({ capacity: 2, windowMs: 60_000 });
    const service = new UrlShortenerService({
      repo,
      codeGenerator: fixedGenerator("code1", "code2", "code3"),
      rateLimiter,
      globalRateLimiter,
    });

    await service.shorten({ url: "https://a.com", clientKey: "ip-1" });
    await service.shorten({ url: "https://b.com", clientKey: "ip-2" });
    await expect(service.shorten({ url: "https://c.com", clientKey: "ip-3" })).rejects.toThrow(
      RateLimitError,
    );
  });

  it("retries on code collision then succeeds", async () => {
    const { repo, service } = build({
      codeGenerator: fixedGenerator("taken", "fresh"),
    });
    await repo.save({ code: "taken", url: "https://other.com" });
    const result = await service.shorten({ url: "https://new.com", clientKey: "ip" });
    expect(result.code).toBe("fresh");
  });

  it("gives up after maxRetries collisions", async () => {
    const { repo, service } = build({
      codeGenerator: fixedGenerator("x", "x", "x"),
      maxRetries: 2,
    });
    await repo.save({ code: "x", url: "https://other.com" });
    await expect(service.shorten({ url: "https://new.com", clientKey: "ip" })).rejects.toThrow(
      CodeCollisionError,
    );
  });

  it("recovers from a lost dedup race and returns the winner's code as reused", async () => {
    // Simulate: findByUrl misses (the other request hasn't committed yet), our
    // save loses the race and hits the url unique constraint (UrlConflictError),
    // and the re-read then finds the winner's row.
    const winner: ShortenedUrl = {
      id: "w1",
      code: "winner",
      url: "https://race.com",
      createdAt: new Date(),
    };
    let findCalls = 0;
    const repo: UrlRepository = {
      findByUrl: async () => (findCalls++ === 0 ? null : winner),
      save: async () => {
        throw new UrlConflictError();
      },
      findByCode: async () => null,
      listWithStats: async () => [],
      recordClick: async () => {},
    };
    const service = new UrlShortenerService({
      repo,
      codeGenerator: fixedGenerator("mine"),
      rateLimiter: createInMemoryRateLimiter({ capacity: 100, windowMs: 60_000 }),
    });
    const result = await service.shorten({ url: "https://race.com", clientKey: "ip" });
    expect(result.code).toBe("winner");
    expect(result.reused).toBe(true);
  });
});

describe("UrlShortenerService.resolve", () => {
  it("returns the url and records a click", async () => {
    const { repo, service } = build();
    await service.shorten({ url: "https://example.com", clientKey: "ip" });
    const url = await service.resolve("code1", { referrer: "r", userAgent: "ua" });
    expect(url).toBe("https://example.com");
    const stats = await repo.listWithStats();
    expect(stats[0].clickCount).toBe(1);
  });

  it("throws CodeNotFoundError for unknown code", async () => {
    const { service } = build();
    await expect(service.resolve("nope", {})).rejects.toThrow(CodeNotFoundError);
  });

  it("still redirects if click recording fails", async () => {
    const { repo, service } = build();
    await service.shorten({ url: "https://example.com", clientKey: "ip" });
    vi.spyOn(repo, "recordClick").mockRejectedValueOnce(new Error("db down"));
    const url = await service.resolve("code1", {});
    expect(url).toBe("https://example.com");
  });
});

describe("UrlShortenerService.list", () => {
  it("returns stats", async () => {
    const { service } = build({ codeGenerator: fixedGenerator("a", "b") });
    await service.shorten({ url: "https://a.com", clientKey: "ip" });
    await service.shorten({ url: "https://b.com", clientKey: "ip" });
    const list = await service.list();
    expect(list).toHaveLength(2);
  });
});
