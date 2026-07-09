import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";

export interface UrlRepository {
  /**
   * Persist a new short URL. Throws `CodeCollisionError` if `code` is taken, or
   * `UrlConflictError` if `url` is already stored (lost dedup race).
   */
  save(input: { code: string; url: string }): Promise<ShortenedUrl>;
  findByCode(code: string): Promise<ShortenedUrl | null>;
  findByUrl(url: string): Promise<ShortenedUrl | null>;
  /** All URLs with their click counts, newest first. */
  listWithStats(): Promise<UrlWithStats[]>;
  recordClick(urlId: string, input: ClickInput): Promise<void>;
}
