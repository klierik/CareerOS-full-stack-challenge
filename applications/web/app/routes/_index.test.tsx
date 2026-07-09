import { describe, it, expect, vi, beforeEach } from "vitest";

const shorten = vi.fn();
vi.mock("~/lib/services.server", () => ({
  getService: () => ({ shorten }),
  getPublicBaseUrl: () => "http://localhost:3300/s",
  getMaxUrlLength: () => 2048,
  ensureMigrated: () => Promise.resolve(),
  clientKey: () => "test-ip",
}));

import { action, loader, validateUrlValue } from "./_index";
import { InvalidUrlError, RateLimitError } from "@url-shortener/engine";

function actionRequest(url: string) {
  const body = new URLSearchParams({ url });
  return new Request("http://localhost/", { method: "POST", body });
}

describe("_index action", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns the short url on success", async () => {
    shorten.mockResolvedValue({ code: "abc1234", url: "https://example.com" });
    const res = await action({ request: actionRequest("https://example.com") } as never);
    expect(res).toMatchObject({ ok: true, code: "abc1234" });
    expect((res as { shortUrl: string }).shortUrl).toBe("http://localhost:3300/s/abc1234");
  });

  it("returns a friendly error for invalid urls", async () => {
    shorten.mockRejectedValue(new InvalidUrlError("Only http and https URLs are allowed"));
    const res = await action({ request: actionRequest("javascript:alert(1)") } as never);
    expect(res).toMatchObject({ ok: false });
    expect((res as { error: string }).error).toMatch(/http and https/);
  });

  it("returns a friendly error when rate limited", async () => {
    shorten.mockRejectedValue(new RateLimitError());
    const res = await action({ request: actionRequest("https://example.com") } as never);
    expect(res).toMatchObject({ ok: false });
    expect((res as { error: string }).error).toMatch(/too many/i);
  });
});

describe("_index loader", () => {
  it("exposes the env-driven max URL length to the client", () => {
    // getMaxUrlLength is mocked to 2048 (backed by config's MAX_URL_LENGTH env).
    expect(loader()).toEqual({ maxUrlLength: 2048 });
  });
});

describe("validateUrlValue (client-side)", () => {
  const MAX = 2048;

  it("accepts a valid http(s) url", () => {
    expect(validateUrlValue("https://example.com/path", MAX)).toBeNull();
    expect(validateUrlValue("  http://example.com  ", MAX)).toBeNull();
  });

  it("rejects an empty value", () => {
    expect(validateUrlValue("", MAX)).toMatch(/required/i);
    expect(validateUrlValue("   ", MAX)).toMatch(/required/i);
  });

  it("rejects an unparseable url", () => {
    expect(validateUrlValue("not a url", MAX)).toMatch(/valid url/i);
  });

  it("rejects non-http(s) schemes", () => {
    expect(validateUrlValue("javascript:alert(1)", MAX)).toMatch(/http and https/i);
    expect(validateUrlValue("ftp://example.com", MAX)).toMatch(/http and https/i);
  });

  it("rejects a url longer than the provided max length", () => {
    expect(validateUrlValue("https://example.com/" + "a".repeat(3000), MAX)).toMatch(/too long/i);
    // Bound is driven by the argument, not a hardcoded constant:
    expect(validateUrlValue("https://example.com/aaaa", 10)).toMatch(/too long/i);
  });
});
