import { describe, it, expect, vi, beforeEach } from "vitest";

const list = vi.fn();
vi.mock("~/lib/services.server", () => ({
  getService: () => ({ list }),
  getPublicBaseUrl: () => "http://localhost:3300/s",
  ensureMigrated: () => Promise.resolve(),
}));

import { loader } from "./urls._index";

describe("urls loader", () => {
  beforeEach(() => list.mockReset());

  it("returns items with the base url", async () => {
    list.mockResolvedValue([
      { code: "abc", url: "https://a.com", clickCount: 3, createdAt: new Date() },
    ]);
    const data = await loader({ request: new Request("http://localhost/urls") } as never);
    expect(data.baseUrl).toBe("http://localhost:3300/s");
    expect(data.items).toHaveLength(1);
    expect(data.items[0].clickCount).toBe(3);
  });
});
