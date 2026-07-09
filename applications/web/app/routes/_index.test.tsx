import { describe, it, expect, vi, beforeEach } from "vitest";

const shorten = vi.fn();
vi.mock("~/lib/services.server", () => ({
  getService: () => ({ shorten }),
  getPublicBaseUrl: () => "http://localhost:3300/s",
  getMaxUrlLength: () => 2048,
  ensureMigrated: () => Promise.resolve(),
  clientKey: () => "test-ip",
}));

import { action, loader } from "./_index";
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
    shorten.mockResolvedValue({ code: "abc1234", url: "https://example.com", reused: false });
    const res = await action({ request: actionRequest("https://example.com") } as never);
    expect(res).toMatchObject({ ok: true, code: "abc1234", reused: false });
    expect((res as { shortUrl: string }).shortUrl).toBe("http://localhost:3300/s/abc1234");
  });

  it("flags a previously-shortened url as reused", async () => {
    shorten.mockResolvedValue({ code: "abc1234", url: "https://example.com", reused: true });
    const res = await action({ request: actionRequest("https://example.com") } as never);
    expect(res).toMatchObject({ ok: true, code: "abc1234", reused: true });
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
