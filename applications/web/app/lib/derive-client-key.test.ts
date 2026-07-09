// @vitest-environment node
import { describe, it, expect } from "vitest";
import { deriveClientKey } from "~/lib/services.server";

function req(headers: Record<string, string>) {
  return new Request("http://localhost/", { headers });
}

describe("deriveClientKey", () => {
  it("uses the first hop of x-forwarded-for when trustProxy is true", () => {
    const key = deriveClientKey(
      req({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }),
      true
    );
    expect(key).toBe("1.2.3.4");
  });

  it("falls back to x-real-ip when trustProxy is true and no x-forwarded-for", () => {
    const key = deriveClientKey(req({ "x-real-ip": "9.9.9.9" }), true);
    expect(key).toBe("9.9.9.9");
  });

  it("falls back to unknown when trustProxy is true and no proxy headers present", () => {
    const key = deriveClientKey(req({}), true);
    expect(key).toBe("unknown");
  });

  it("ignores a spoofed x-forwarded-for header when trustProxy is false", () => {
    const key = deriveClientKey(
      req({ "x-forwarded-for": "6.6.6.6" }),
      false
    );
    expect(key).toBe("__noproxy__");
  });
});
