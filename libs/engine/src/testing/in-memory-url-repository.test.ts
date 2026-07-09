import { describe, it, expect } from "vitest";
import { InMemoryUrlRepository } from "./in-memory-url-repository";
import { CodeCollisionError, UrlConflictError } from "../domain/errors";

describe("InMemoryUrlRepository", () => {
  it("saves and finds by code and url", async () => {
    const repo = new InMemoryUrlRepository();
    const saved = await repo.save({ code: "abc123", url: "https://a.com" });
    expect(saved.code).toBe("abc123");
    expect(saved.id).toBeTruthy();
    expect(await repo.findByCode("abc123")).toMatchObject({ url: "https://a.com" });
    expect(await repo.findByUrl("https://a.com")).toMatchObject({ code: "abc123" });
  });

  it("returns null for misses", async () => {
    const repo = new InMemoryUrlRepository();
    expect(await repo.findByCode("nope")).toBeNull();
    expect(await repo.findByUrl("https://nope.com")).toBeNull();
  });

  it("throws CodeCollisionError on duplicate code", async () => {
    const repo = new InMemoryUrlRepository();
    await repo.save({ code: "dup", url: "https://a.com" });
    await expect(repo.save({ code: "dup", url: "https://b.com" })).rejects.toThrow(
      CodeCollisionError,
    );
  });

  it("throws UrlConflictError on duplicate url", async () => {
    const repo = new InMemoryUrlRepository();
    await repo.save({ code: "aaa", url: "https://same.com" });
    await expect(repo.save({ code: "bbb", url: "https://same.com" })).rejects.toThrow(
      UrlConflictError,
    );
  });

  it("records clicks and reports counts, newest first", async () => {
    const repo = new InMemoryUrlRepository();
    const a = await repo.save({ code: "a", url: "https://a.com" });
    await repo.save({ code: "b", url: "https://b.com" });
    await repo.recordClick(a.id, { referrer: null, userAgent: null });
    await repo.recordClick(a.id, {});
    const stats = await repo.listWithStats();
    expect(stats.map((s) => s.code)).toEqual(["b", "a"]);
    expect(stats.find((s) => s.code === "a")!.clickCount).toBe(2);
    expect(stats.find((s) => s.code === "b")!.clickCount).toBe(0);
  });
});
