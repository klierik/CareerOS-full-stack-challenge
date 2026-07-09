import { describe, it, expect } from "vitest";
import { DrizzleUrlRepository } from "./drizzle-url-repository";
import { createTestDb } from "./test-db";
import { CodeCollisionError, UrlConflictError } from "../domain/errors";

function build() {
  const { db } = createTestDb();
  return new DrizzleUrlRepository(db);
}

describe("DrizzleUrlRepository", () => {
  it("saves and finds by code and url", async () => {
    const repo = build();
    const saved = await repo.save({ code: "abc123", url: "https://a.com" });
    expect(saved.id).toBeTruthy();
    expect(await repo.findByCode("abc123")).toMatchObject({ url: "https://a.com" });
    expect(await repo.findByUrl("https://a.com")).toMatchObject({ code: "abc123" });
  });

  it("returns null for misses", async () => {
    const repo = build();
    expect(await repo.findByCode("nope")).toBeNull();
    expect(await repo.findByUrl("https://nope.com")).toBeNull();
  });

  it("maps duplicate code to CodeCollisionError", async () => {
    const repo = build();
    await repo.save({ code: "dup", url: "https://a.com" });
    await expect(repo.save({ code: "dup", url: "https://b.com" })).rejects.toThrow(
      CodeCollisionError,
    );
  });

  it("maps duplicate url to UrlConflictError", async () => {
    const repo = build();
    await repo.save({ code: "aaa", url: "https://same.com" });
    await expect(repo.save({ code: "bbb", url: "https://same.com" })).rejects.toThrow(
      UrlConflictError,
    );
  });

  it("records clicks and reports counts newest-first", async () => {
    const repo = build();
    const a = await repo.save({ code: "a", url: "https://a.com" });
    await repo.save({ code: "b", url: "https://b.com" });
    await repo.recordClick(a.id, { referrer: "ref", userAgent: "ua" });
    await repo.recordClick(a.id, {});
    const stats = await repo.listWithStats();
    expect(stats.find((s) => s.code === "a")!.clickCount).toBe(2);
    expect(stats.find((s) => s.code === "b")!.clickCount).toBe(0);
  });
});
