import { describe, it, expect } from "vitest";
import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("parses required env with defaults", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      PUBLIC_URL: "http://localhost:3300",
    });
    expect(cfg.databaseUrl).toContain("postgres://");
    expect(cfg.publicUrl).toBe("http://localhost:3300");
    expect(cfg.rateLimit.capacity).toBe(10);
    expect(cfg.code.length).toBe(7);
    expect(cfg.maxUrlLength).toBe(2048);
    expect(cfg.trustProxy).toBe(false);
    expect(cfg.rateLimit.globalCapacity).toBe(60);
  });

  it("throws when DATABASE_URL is missing", () => {
    expect(() => loadConfig({ PUBLIC_URL: "http://x" })).toThrow();
  });

  it("throws when PUBLIC_URL is missing", () => {
    expect(() => loadConfig({ DATABASE_URL: "postgres://x" })).toThrow();
  });

  it("reads optional overrides", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://x",
      PUBLIC_URL: "http://x",
      RATE_LIMIT_CAPACITY: "5",
      RATE_LIMIT_WINDOW_MS: "1000",
      CODE_LENGTH: "9",
      RATE_LIMIT_GLOBAL_CAPACITY: "25",
    });
    expect(cfg.rateLimit.capacity).toBe(5);
    expect(cfg.rateLimit.windowMs).toBe(1000);
    expect(cfg.code.length).toBe(9);
    expect(cfg.rateLimit.globalCapacity).toBe(25);
  });

  it("treats TRUST_PROXY=true as trusted", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://x",
      PUBLIC_URL: "http://x",
      TRUST_PROXY: "true",
    });
    expect(cfg.trustProxy).toBe(true);
  });

  it("treats TRUST_PROXY=false as untrusted", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://x",
      PUBLIC_URL: "http://x",
      TRUST_PROXY: "false",
    });
    expect(cfg.trustProxy).toBe(false);
  });

  it("is case-insensitive for TRUST_PROXY=TRUE", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://x",
      PUBLIC_URL: "http://x",
      TRUST_PROXY: "TRUE",
    });
    expect(cfg.trustProxy).toBe(true);
  });

  it("defaults trustProxy to false when unset", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://x",
      PUBLIC_URL: "http://x",
    });
    expect(cfg.trustProxy).toBe(false);
  });
});
