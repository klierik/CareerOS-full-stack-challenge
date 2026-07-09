import { z } from "zod";
import { InvalidUrlError } from "../domain/errors";

export const MAX_URL_LENGTH = 2048;

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

function isBlockedIpv4(a: number, b: number): boolean {
  if (a === 0) return true;
  if (a === 127) return true; // loopback
  if (a === 10) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 169 && b === 254) return true; // link-local
  return false;
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".internal")) return true;
  if (host === "0.0.0.0") return true;

  // IPv4 literal
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return isBlockedIpv4(Number(v4[1]), Number(v4[2]));

  // IPv6 forms (brackets already stripped)
  if (host.includes(":")) {
    if (host === "::1" || host === "::") return true; // loopback / unspecified
    // link-local fe80::/10 (fe80–febf) and unique-local fc00::/7 (fc/fd)
    if (/^fe[89ab]/.test(host)) return true;
    if (/^f[cd]/.test(host)) return true;
    // IPv4-mapped IPv6: dotted (::ffff:a.b.c.d) or hex (::ffff:aabb:ccdd)
    const mappedDotted = host.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (mappedDotted) return isBlockedIpv4(Number(mappedDotted[1]), Number(mappedDotted[2]));
    const mappedHex = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      return isBlockedIpv4((hi >> 8) & 0xff, hi & 0xff);
    }
  }
  return false;
}

export function validateUrl(
  input: unknown,
  opts?: { maxLength?: number }
): string {
  const maxLength = opts?.maxLength ?? MAX_URL_LENGTH;

  const parsed = z
    .string()
    .trim()
    .min(1)
    .max(maxLength)
    .safeParse(input);
  if (!parsed.success) {
    throw new InvalidUrlError("URL is required and must be under the length limit");
  }

  let url: URL;
  try {
    url = new URL(parsed.data);
  } catch {
    throw new InvalidUrlError("Please enter a valid URL");
  }

  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new InvalidUrlError("Only http and https URLs are allowed");
  }
  if (isBlockedHost(url.hostname)) {
    throw new InvalidUrlError("That host is not allowed");
  }

  return parsed.data;
}
