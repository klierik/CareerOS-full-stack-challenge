import { describe, it, expect } from "vitest";
import { MAX_URL_LENGTH } from "@url-shortener/engine";
import { validateUrlValue } from "./validate-url";

describe("validateUrlValue (client-side)", () => {
  // Canonical default from the engine (single source of truth), not a magic
  // literal. At runtime the real bound comes from the loader (env MAX_URL_LENGTH).
  const MAX = MAX_URL_LENGTH;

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
