// Domain
export type { ShortenedUrl, UrlWithStats } from "./domain/shortened-url";
export type { Click, ClickInput } from "./domain/click";
export {
  InvalidUrlError,
  CodeNotFoundError,
  RateLimitError,
  CodeCollisionError,
  UrlConflictError,
} from "./domain/errors";

// Ports
export type { UrlRepository } from "./ports/url-repository";
export type { RateLimiter } from "./ports/rate-limiter";

// Code generation, validation, rate limiting
export { createCodeGenerator, type CodeGenerator } from "./code/code-generator";
export { validateUrl, MAX_URL_LENGTH } from "./validation/url-validator";
export { createInMemoryRateLimiter } from "./ratelimit/in-memory-rate-limiter";

// Service
export { UrlShortenerService, type ShortenResult } from "./services/url-shortener";

// Config
export { loadConfig, type AppConfig } from "./config";

// Persistence
export { createDb, type Database } from "./db/client";
export { DrizzleUrlRepository } from "./db/drizzle-url-repository";
export { runMigrations } from "./db/migrate";
