import { z } from "zod";
import { InvalidUrlError } from "../domain/errors";

export const MAX_URL_LENGTH = 2048;

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host.endsWith(".internal")) {
    return true;
  }
  if (host === "0.0.0.0") return true;
  // IPv4 literal checks
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 127) return true; // loopback
    if (a === 10) return true; // private
    if (a === 192 && b === 168) return true; // private
    if (a === 172 && b >= 16 && b <= 31) return true; // private
    if (a === 169 && b === 254) return true; // link-local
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
