/**
 * Client-side URL check for instant feedback on submit. Mirrors the engine's
 * core rules (parseable, http/https, length). The server re-validates
 * authoritatively (including SSRF host blocking) — this is UX, not security.
 * `maxLength` comes from the loader (env `MAX_URL_LENGTH`), keeping client and
 * server bounded by the same value. Returns an error message, or null when valid.
 */
export function validateUrlValue(value: string, maxLength: number): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "URL is required";
  if (trimmed.length > maxLength) {
    return `URL is too long (max ${maxLength} characters)`;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Please enter a valid URL";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "Only http and https URLs are allowed";
  }
  return null;
}
