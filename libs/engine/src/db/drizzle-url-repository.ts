import { eq, sql } from "drizzle-orm";
import type { Database } from "./client";
import { urls, clicks } from "./schema";
import type { UrlRepository } from "../ports/url-repository";
import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";
import { CodeCollisionError, UrlConflictError } from "../domain/errors";

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("code" in err && (err as { code?: string }).code === "23505") return true;
  // drizzle-orm wraps driver errors in a DrizzleQueryError with the original
  // error attached as `.cause` (standard ES2022 error-cause chaining). Real
  // pg (and pg-mem) both throw the SQLSTATE-bearing error from the driver, so
  // unwrap the cause chain to find it there too.
  if ("cause" in err) return isUniqueViolation((err as { cause?: unknown }).cause);
  return false;
}

export class DrizzleUrlRepository implements UrlRepository {
  constructor(private readonly db: Database) {}

  async save(input: { code: string; url: string }): Promise<ShortenedUrl> {
    try {
      const [row] = await this.db
        .insert(urls)
        .values({ id: crypto.randomUUID(), code: input.code, url: input.url })
        .returning();
      return this.toEntity(row);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      // Two unique constraints can fire: `url` (dedup race — someone already
      // shortened this URL) or `code` (generated code collided). Distinguish by
      // re-reading — portable across pg and pg-mem without parsing constraint
      // names. Only runs on the rare conflict path.
      const existing = await this.findByUrl(input.url);
      throw existing ? new UrlConflictError() : new CodeCollisionError();
    }
  }

  async findByCode(code: string): Promise<ShortenedUrl | null> {
    const [row] = await this.db.select().from(urls).where(eq(urls.code, code)).limit(1);
    return row ? this.toEntity(row) : null;
  }

  async findByUrl(url: string): Promise<ShortenedUrl | null> {
    const [row] = await this.db.select().from(urls).where(eq(urls.url, url)).limit(1);
    return row ? this.toEntity(row) : null;
  }

  async listWithStats(): Promise<UrlWithStats[]> {
    const rows = await this.db
      .select({
        code: urls.code,
        url: urls.url,
        createdAt: urls.createdAt,
        clickCount: sql<number>`count(${clicks.id})`,
      })
      .from(urls)
      .leftJoin(clicks, eq(clicks.urlId, urls.id))
      // Group by every selected non-aggregate column, not just the primary
      // key. Postgres alone would allow `groupBy(urls.id)` (it infers the
      // other urls columns are functionally dependent on the PK), but that
      // inference isn't universal SQL behavior — spelling it out is
      // equivalent on Postgres and portable to engines that require it.
      .groupBy(urls.id, urls.code, urls.url, urls.createdAt)
      .orderBy(sql`${urls.createdAt} desc`);
    return rows.map((r) => ({
      code: r.code,
      url: r.url,
      createdAt: r.createdAt,
      clickCount: Number(r.clickCount),
    }));
  }

  async recordClick(urlId: string, input: ClickInput): Promise<void> {
    await this.db.insert(clicks).values({
      id: crypto.randomUUID(),
      urlId,
      referrer: input.referrer ?? null,
      userAgent: input.userAgent ?? null,
    });
  }

  private toEntity(row: typeof urls.$inferSelect): ShortenedUrl {
    return { id: row.id, code: row.code, url: row.url, createdAt: row.createdAt };
  }
}
