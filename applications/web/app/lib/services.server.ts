import {
  loadConfig,
  createDb,
  DrizzleUrlRepository,
  createCodeGenerator,
  createInMemoryRateLimiter,
  UrlShortenerService,
  runMigrations,
  type AppConfig,
} from "@url-shortener/engine";

let config: AppConfig | null = null;
let service: UrlShortenerService | null = null;
let migrated: Promise<void> | null = null;

function getConfig(): AppConfig {
  if (!config) config = loadConfig();
  return config;
}

export function getService(): UrlShortenerService {
  if (service) return service;
  const cfg = getConfig();
  const { db } = createDb(cfg.databaseUrl);
  const repo = new DrizzleUrlRepository(db);
  const codeGenerator = createCodeGenerator({ length: cfg.code.length });
  const rateLimiter = createInMemoryRateLimiter(cfg.rateLimit);
  const globalRateLimiter = createInMemoryRateLimiter({
    capacity: cfg.rateLimit.globalCapacity,
    windowMs: cfg.rateLimit.windowMs,
  });
  service = new UrlShortenerService({
    repo,
    codeGenerator,
    rateLimiter,
    globalRateLimiter,
    maxUrlLength: cfg.maxUrlLength,
  });
  return service;
}

export function getPublicBaseUrl(): string {
  return `${getConfig().publicUrl.replace(/\/$/, "")}/s`;
}

/** Max URL length (env `MAX_URL_LENGTH`), exposed so the client can pre-validate. */
export function getMaxUrlLength(): number {
  return getConfig().maxUrlLength;
}

/** Run DB migrations exactly once per process. */
export function ensureMigrated(): Promise<void> {
  if (!migrated) migrated = runMigrations(getConfig().databaseUrl);
  return migrated;
}

/**
 * Derive a rate-limit key from the request (best-effort client IP).
 *
 * `x-forwarded-for` / `x-real-ip` are client-controlled unless a trusted
 * reverse proxy is guaranteed to set (and overwrite) them. When we are not
 * behind such a proxy, trusting these headers lets an attacker mint a fresh
 * bucket per request and bypass per-client rate limiting entirely — so we
 * deliberately ignore them and fall back to a single shared key. Combined
 * with the service's global ceiling, this still bounds total throughput.
 */
export function deriveClientKey(request: Request, trustProxy: boolean): string {
  if (!trustProxy) return "__noproxy__";
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

export function clientKey(request: Request): string {
  return deriveClientKey(request, getConfig().trustProxy);
}
