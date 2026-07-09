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
  service = new UrlShortenerService({
    repo,
    codeGenerator,
    rateLimiter,
    maxUrlLength: cfg.maxUrlLength,
  });
  return service;
}

export function getPublicBaseUrl(): string {
  return `${getConfig().publicUrl.replace(/\/$/, "")}/s`;
}

/** Run DB migrations exactly once per process. */
export function ensureMigrated(): Promise<void> {
  if (!migrated) migrated = runMigrations(getConfig().databaseUrl);
  return migrated;
}

/** Derive a rate-limit key from the request (best-effort client IP). */
export function clientKey(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}
