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

// Pool type comes from the engine's factory so the web layer never imports `pg`
// directly (keeps the `@url-shortener/engine`-only import boundary).
type DbPool = ReturnType<typeof createDb>["pool"];

let config: AppConfig | null = null;
let service: UrlShortenerService | null = null;
let pool: DbPool | null = null;
let migrated: Promise<void> | null = null;
let shutdownRegistered = false;

function getConfig(): AppConfig {
  if (!config) config = loadConfig();
  return config;
}

/** Close the DB pool once on process termination (graceful shutdown). */
function registerShutdown(): void {
  if (shutdownRegistered) return;
  shutdownRegistered = true;
  const close = () => {
    void pool?.end().catch(() => {});
  };
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
}

export function getService(): UrlShortenerService {
  if (service) return service;
  const cfg = getConfig();
  const { db, pool: dbPool } = createDb(cfg.databaseUrl);
  pool = dbPool;
  registerShutdown();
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

/**
 * Run DB migrations exactly once per process. A *failed* run (e.g. the DB isn't
 * ready yet) resets the cache so the next request retries, instead of caching a
 * rejected promise and serving 500s until the process restarts.
 */
export function ensureMigrated(): Promise<void> {
  if (!migrated) {
    migrated = runMigrations(getConfig().databaseUrl).catch((err) => {
      migrated = null;
      throw err;
    });
  }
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
