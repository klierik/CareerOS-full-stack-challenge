// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const resolve = vi.fn();
vi.mock("~/lib/services.server", () => ({
  getService: () => ({ resolve }),
  ensureMigrated: () => Promise.resolve(),
}));

import { loader } from "./s.$code";
import { CodeNotFoundError } from "@url-shortener/engine";

function req() {
  return new Request("http://localhost/s/abc", {
    headers: { referer: "http://ref", "user-agent": "ua" },
  });
}

describe("s.$code loader", () => {
  beforeEach(() => vi.resetAllMocks());

  it("redirects to the resolved url", async () => {
    resolve.mockResolvedValue("https://example.com");
    const res = (await loader({
      request: req(),
      params: { code: "abc" },
    } as never)) as Response;
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.com");
    expect(resolve).toHaveBeenCalledWith("abc", { referrer: "http://ref", userAgent: "ua" });
  });

  it("throws a 404 Response for unknown codes", async () => {
    resolve.mockRejectedValue(new CodeNotFoundError());
    await expect(
      loader({ request: req(), params: { code: "nope" } } as never),
    ).rejects.toMatchObject({ status: 404 });
  });
});
