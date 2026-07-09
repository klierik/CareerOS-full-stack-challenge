import type { UrlRepository } from "../ports/url-repository";
import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";
import { CodeCollisionError, UrlConflictError } from "../domain/errors";

export class InMemoryUrlRepository implements UrlRepository {
  private urls: ShortenedUrl[] = [];
  private clicks: { urlId: string }[] = [];
  private seq = 0;

  async save(input: { code: string; url: string }): Promise<ShortenedUrl> {
    // Mirror the DB's unique constraints (url checked first, like the Drizzle
    // adapter's conflict resolution) so tests exercise the same error paths.
    if (this.urls.some((u) => u.url === input.url)) {
      throw new UrlConflictError();
    }
    if (this.urls.some((u) => u.code === input.code)) {
      throw new CodeCollisionError();
    }
    const row: ShortenedUrl = {
      id: `mem-${++this.seq}`,
      code: input.code,
      url: input.url,
      createdAt: new Date(this.seq), // deterministic ordering for tests
    };
    this.urls.push(row);
    return row;
  }

  async findByCode(code: string): Promise<ShortenedUrl | null> {
    return this.urls.find((u) => u.code === code) ?? null;
  }

  async findByUrl(url: string): Promise<ShortenedUrl | null> {
    return this.urls.find((u) => u.url === url) ?? null;
  }

  async listWithStats(): Promise<UrlWithStats[]> {
    return [...this.urls]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((u) => ({
        code: u.code,
        url: u.url,
        createdAt: u.createdAt,
        clickCount: this.clicks.filter((c) => c.urlId === u.id).length,
      }));
  }

  async recordClick(urlId: string, _input: ClickInput): Promise<void> {
    this.clicks.push({ urlId });
  }
}
