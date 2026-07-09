import { describe, it, expect } from "vitest";
import { validateUrl } from "./url-validator";
import { InvalidUrlError } from "../domain/errors";

describe("validateUrl", () => {
  it("accepts a normal https URL and returns it trimmed", () => {
    expect(validateUrl("  https://example.com/path?q=1  ")).toBe(
      "https://example.com/path?q=1"
    );
  });

  it("accepts http", () => {
    expect(validateUrl("http://example.com")).toBe("http://example.com");
  });

  it.each([
    ["empty", ""],
    ["not a string", 42],
    ["unparseable", "not a url"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,hi"],
    ["file scheme", "file:///etc/passwd"],
    ["ftp scheme", "ftp://example.com"],
    ["localhost", "http://localhost/x"],
    ["loopback ip", "http://127.0.0.1/x"],
    ["ipv6 loopback", "http://[::1]/x"],
    ["private 10", "http://10.0.0.5/x"],
    ["private 172", "http://172.16.0.1/x"],
    ["private 192", "http://192.168.1.1/x"],
    ["link-local", "http://169.254.169.254/latest/meta-data"],
    ["internal tld", "http://api.internal/x"],
    ["ipv4-mapped ipv6 metadata", "http://[::ffff:a9fe:a9fe]/latest/meta-data"],
    ["ipv4-mapped ipv6 loopback", "http://[::ffff:127.0.0.1]/x"],
    ["ipv6 link-local", "http://[fe80::1]/x"],
    ["ipv6 unique-local", "http://[fd00::1]/x"],
    ["trailing-dot localhost", "http://localhost./x"],
    ["trailing-dot loopback", "http://127.0.0.1./x"],
    ["trailing-dot internal", "http://foo.internal./x"],
  ])("rejects %s", (_label, value) => {
    expect(() => validateUrl(value as unknown)).toThrow(InvalidUrlError);
  });

  it("rejects URLs longer than maxLength", () => {
    const long = "https://example.com/" + "a".repeat(3000);
    expect(() => validateUrl(long)).toThrow(InvalidUrlError);
  });
});
