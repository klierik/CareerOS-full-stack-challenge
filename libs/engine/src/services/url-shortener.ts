import type { UrlRepository } from "../ports/url-repository";
import type { RateLimiter } from "../ports/rate-limiter";
import type { CodeGenerator } from "../code/code-generator";
import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";
import { CodeCollisionError, CodeNotFoundError } from "../domain/errors";
import { MAX_URL_LENGTH, validateUrl } from "../validation/url-validator";

/**
 * Outcome of `shorten`. `reused` is true when the URL was already shortened and
 * the existing code was returned (dedup), false when a new code was created.
 */
export interface ShortenResult extends ShortenedUrl {
  reused: boolean;
}

export class UrlShortenerService {
  private readonly repo: UrlRepository;
  private readonly codeGenerator: CodeGenerator;
  private readonly rateLimiter: RateLimiter;
  private readonly globalRateLimiter?: RateLimiter;
  private readonly maxRetries: number;
  private readonly maxUrlLength: number;

  constructor(deps: {
    repo: UrlRepository;
    codeGenerator: CodeGenerator;
    rateLimiter: RateLimiter;
    globalRateLimiter?: RateLimiter;
    maxRetries?: number;
    maxUrlLength?: number;
  }) {
    this.repo = deps.repo;
    this.codeGenerator = deps.codeGenerator;
    this.rateLimiter = deps.rateLimiter;
    this.globalRateLimiter = deps.globalRateLimiter;
    this.maxRetries = deps.maxRetries ?? 5;
    this.maxUrlLength = deps.maxUrlLength ?? MAX_URL_LENGTH;
  }

  async shorten(input: { url: unknown; clientKey: string }): Promise<ShortenResult> {
    this.globalRateLimiter?.check("__global__");
    this.rateLimiter.check(input.clientKey);
    const url = validateUrl(input.url, { maxLength: this.maxUrlLength });

    const existing = await this.repo.findByUrl(url);
    if (existing) return { ...existing, reused: true };

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const code = this.codeGenerator.generate();
      try {
        const saved = await this.repo.save({ code, url });
        return { ...saved, reused: false };
      } catch (err) {
        if (err instanceof CodeCollisionError) continue;
        throw err;
      }
    }
    throw new CodeCollisionError();
  }

  async resolve(code: string, click: ClickInput): Promise<string> {
    const found = await this.repo.findByCode(code);
    if (!found) throw new CodeNotFoundError();
    try {
      await this.repo.recordClick(found.id, click);
    } catch {
      // Click logging must never block the redirect.
    }
    return found.url;
  }

  list(): Promise<UrlWithStats[]> {
    return this.repo.listWithStats();
  }
}
