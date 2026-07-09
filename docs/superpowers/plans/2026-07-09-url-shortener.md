# URL Shortener Refactor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the deliberately-flawed starter into a clean, tested, Docker-runnable URL shortener with real Postgres persistence, click statistics, security hardening, and a dark shadcn UI.

**Architecture:** Ports & adapters. `@url-shortener/engine` is the framework-agnostic domain core (entities, ports, service, code generator, validator, rate limiter, Drizzle adapter, schema, config). `applications/web` is the React Router v7 SSR server + composition root, importing domain only from `@url-shortener/engine`.

**Tech Stack:** TypeScript, React Router v7 (SSR), React 19, Drizzle ORM + Postgres, Zod, nanoid, Vitest + pg-mem, Tailwind v4 + shadcn (new-york, dark-only), Turbo, pnpm.

## Global Constraints

- **Full spec:** `docs/superpowers/specs/2026-07-09-url-shortener-design.md` — every task's requirements implicitly include it.
- **pnpm 10.20.0** (enforced via `packageManager`); Node 20+ (Docker base `node:20-alpine`, local dev on 24 OK).
- **Import boundary:** `applications/web` imports domain ONLY from `@url-shortener/engine`, never deep paths. New domain concepts are exported through `libs/engine/src/index.ts`.
- **Engine is dependency-injected:** domain/services depend on interfaces (`UrlRepository`, `RateLimiter`, `CodeGenerator`), never on Drizzle/React/HTTP. Adapters wired at the web composition root.
- **UUIDs generated in app layer** via `crypto.randomUUID()`, never a DB `gen_random_uuid()` default (keeps Drizzle repo portable + pg-mem tests reliable).
- **Click count** = `COUNT(clicks)` aggregate, no denormalized counter.
- **Server-only modules** use the `.server.ts` suffix so they never enter the client bundle.
- **Theme:** dark only. No light block, no toggle.
- **Human-mistake caveat:** if install/build/run fails, suspect dependency versions/config before assuming a puzzle. Fix directly.
- **Dependency version floors** (install latest compatible; these are known-good, aligned with the react-19 reference ui-kit):
  - engine: `drizzle-orm@^0.44`, `pg@^8.13`, `nanoid@^5.1`, `zod@^4.4`; dev: `drizzle-kit@^0.31`, `vitest@^3.2`, `pg-mem@^3.0`, `@types/pg@^8.11`.
  - web: `clsx@^2.1`, `tailwind-merge@^3.6`, `class-variance-authority@^0.7`, `@radix-ui/react-slot@^1.3`, `@radix-ui/react-label@^2.1`, `lucide-react@^0.400`, `sonner@^1.7`; dev: `vitest@^3.2`, `@testing-library/react@^16.3`, `@testing-library/jest-dom@^6.9`, `happy-dom@^20`.
  - If `lucide-react@^0.400` mismatches the installed React 19, take whatever `pnpm add` resolves as compatible — do not fight the resolver.

---

## Task 0: Test tooling + engine emit cleanup

**Files:**
- Modify: `libs/engine/package.json`
- Modify: `libs/engine/tsconfig.json`
- Modify: `turbo.json`
- Create: `libs/engine/vitest.config.ts`
- Create: `libs/engine/src/smoke.test.ts`
- Delete: `libs/engine/dist/` (stale build output)

**Interfaces:**
- Produces: a working `pnpm --filter @url-shortener/engine test` command and a `test` turbo task.

- [ ] **Step 1: Install engine dev deps**

Run:
```bash
pnpm --filter @url-shortener/engine add -D vitest@^3.2
```

- [ ] **Step 2: Create `libs/engine/vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
```

- [ ] **Step 3: Write smoke test `libs/engine/src/smoke.test.ts`**

```ts
import { describe, it, expect } from "vitest";

describe("test runner", () => {
  it("runs", () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 4: Add `test` script to `libs/engine/package.json`**

In `scripts`, add:
```json
"test": "vitest run",
"test:watch": "vitest"
```
Add to `devDependencies` (already installed in Step 1): `"vitest": "^3.2"`.

- [ ] **Step 5: Make engine typecheck-only (remove dist emit)**

Replace `libs/engine/tsconfig.json` with:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022"],
    "types": ["node"],
    "noEmit": true
  },
  "include": ["src"],
  "exclude": ["node_modules", "dist"]
}
```
Change `libs/engine/package.json` `scripts.build` from `"tsc"` to `"tsc --noEmit"` and `scripts.dev` from `"tsc --watch"` to `"tsc --noEmit --watch"`. Delete the now-unused `dist/` dir.

> Note: the root `tsconfig.json` uses project `references`. With `noEmit` the reference is typecheck-only; if `tsc --build` complains about `composite`, drop the engine entry from `references` (web transpiles engine source directly via Vite, so the reference is not needed for the build). Verify `pnpm typecheck` still passes at Step 8.

- [ ] **Step 6: Add `test` task to `turbo.json`**

Add inside `tasks`:
```json
"test": {
  "dependsOn": ["^build"],
  "outputs": []
}
```

- [ ] **Step 7: Run the smoke test**

Run: `pnpm --filter @url-shortener/engine test`
Expected: 1 passed.

- [ ] **Step 8: Typecheck + delete dist + commit**

Run: `rm -rf libs/engine/dist && pnpm typecheck`
Expected: all packages pass.
```bash
git add libs/engine turbo.json
git commit -m "chore(engine): add vitest, make engine typecheck-only, add turbo test task"
```

---

## Task 1: Domain entities + errors

**Files:**
- Create: `libs/engine/src/domain/shortened-url.ts`
- Create: `libs/engine/src/domain/click.ts`
- Create: `libs/engine/src/domain/errors.ts`

**Interfaces:**
- Produces:
  - `ShortenedUrl { id: string; code: string; url: string; createdAt: Date }`
  - `UrlWithStats { code: string; url: string; clickCount: number; createdAt: Date }`
  - `Click { id: string; urlId: string; clickedAt: Date; referrer: string | null; userAgent: string | null }`
  - `ClickInput { referrer?: string | null; userAgent?: string | null }`
  - `InvalidUrlError`, `CodeNotFoundError`, `RateLimitError`, `CodeCollisionError` (all extend `Error`, set `.name`).

- [ ] **Step 1: Create `libs/engine/src/domain/shortened-url.ts`**

```ts
export interface ShortenedUrl {
  id: string;
  code: string;
  url: string;
  createdAt: Date;
}

export interface UrlWithStats {
  code: string;
  url: string;
  clickCount: number;
  createdAt: Date;
}
```

- [ ] **Step 2: Create `libs/engine/src/domain/click.ts`**

```ts
export interface Click {
  id: string;
  urlId: string;
  clickedAt: Date;
  referrer: string | null;
  userAgent: string | null;
}

export interface ClickInput {
  referrer?: string | null;
  userAgent?: string | null;
}
```

- [ ] **Step 3: Create `libs/engine/src/domain/errors.ts`**

```ts
export class InvalidUrlError extends Error {
  constructor(message = "Invalid URL") {
    super(message);
    this.name = "InvalidUrlError";
  }
}

export class CodeNotFoundError extends Error {
  constructor(message = "Short code not found") {
    super(message);
    this.name = "CodeNotFoundError";
  }
}

export class RateLimitError extends Error {
  constructor(message = "Too many requests. Please try again shortly.") {
    super(message);
    this.name = "RateLimitError";
  }
}

export class CodeCollisionError extends Error {
  constructor(message = "Could not generate a unique short code") {
    super(message);
    this.name = "CodeCollisionError";
  }
}
```

- [ ] **Step 4: Typecheck + commit**

Run: `pnpm --filter @url-shortener/engine typecheck`
Expected: pass.
```bash
git add libs/engine/src/domain
git commit -m "feat(engine): add domain entities and typed errors"
```

---

## Task 2: Code generator

**Files:**
- Create: `libs/engine/src/code/code-generator.ts`
- Create: `libs/engine/src/code/code-generator.test.ts`

**Interfaces:**
- Consumes: nanoid.
- Produces:
  - `interface CodeGenerator { generate(): string }`
  - `function createCodeGenerator(opts?: { alphabet?: string; length?: number }): CodeGenerator`
  - Defaults: alphabet `"0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"` (62 chars), length `7` → 62^7 ≈ 3.5e12 codes.

- [ ] **Step 1: Install nanoid**

Run: `pnpm --filter @url-shortener/engine add nanoid@^5.1`

- [ ] **Step 2: Write failing test `libs/engine/src/code/code-generator.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { createCodeGenerator } from "./code-generator";

describe("createCodeGenerator", () => {
  it("generates a code of the default length (7)", () => {
    const gen = createCodeGenerator();
    expect(gen.generate()).toHaveLength(7);
  });

  it("respects a custom length", () => {
    const gen = createCodeGenerator({ length: 10 });
    expect(gen.generate()).toHaveLength(10);
  });

  it("only uses characters from the configured alphabet", () => {
    const gen = createCodeGenerator({ alphabet: "abc", length: 20 });
    expect(gen.generate()).toMatch(/^[abc]{20}$/);
  });

  it("produces distinct codes across many calls (no tiny keyspace)", () => {
    const gen = createCodeGenerator();
    const codes = new Set(Array.from({ length: 1000 }, () => gen.generate()));
    expect(codes.size).toBe(1000);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @url-shortener/engine test`
Expected: FAIL (cannot find module `./code-generator`).

- [ ] **Step 4: Implement `libs/engine/src/code/code-generator.ts`**

```ts
import { customAlphabet } from "nanoid";

export interface CodeGenerator {
  generate(): string;
}

const DEFAULT_ALPHABET =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DEFAULT_LENGTH = 7;

export function createCodeGenerator(opts?: {
  alphabet?: string;
  length?: number;
}): CodeGenerator {
  const alphabet = opts?.alphabet ?? DEFAULT_ALPHABET;
  const length = opts?.length ?? DEFAULT_LENGTH;
  const nanoid = customAlphabet(alphabet, length);
  return { generate: () => nanoid() };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @url-shortener/engine test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add libs/engine/src/code libs/engine/package.json
git commit -m "feat(engine): collision-resistant code generator (nanoid, 62^7)"
```

---

## Task 3: URL validator

**Files:**
- Create: `libs/engine/src/validation/url-validator.ts`
- Create: `libs/engine/src/validation/url-validator.test.ts`

**Interfaces:**
- Consumes: `zod`, `InvalidUrlError`.
- Produces:
  - `const MAX_URL_LENGTH = 2048`
  - `function validateUrl(input: unknown, opts?: { maxLength?: number }): string` — returns the trimmed URL string; throws `InvalidUrlError` on failure.
  - Rejects: non-string, empty, > maxLength, unparseable, scheme ∉ {http, https}, and SSRF hosts (localhost, `127.x`, `::1`, `10.x`, `172.16-31.x`, `192.168.x`, `169.254.x`, `*.internal`).

- [ ] **Step 1: Install zod**

Run: `pnpm --filter @url-shortener/engine add zod@^4.4`

- [ ] **Step 2: Write failing test `libs/engine/src/validation/url-validator.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { validateUrl } from "./url-validator";
import { InvalidUrlError } from "../domain/errors";

describe("validateUrl", () => {
  it("accepts a normal https URL and returns it trimmed", () => {
    expect(validateUrl("  https://example.com/path?q=1  ")).toBe(
      "https://example.com/path?q=1"
    );
  });

  it("accepts http", () => {
    expect(validateUrl("http://example.com")).toBe("http://example.com");
  });

  it.each([
    ["empty", ""],
    ["not a string", 42],
    ["unparseable", "not a url"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,hi"],
    ["file scheme", "file:///etc/passwd"],
    ["ftp scheme", "ftp://example.com"],
    ["localhost", "http://localhost/x"],
    ["loopback ip", "http://127.0.0.1/x"],
    ["ipv6 loopback", "http://[::1]/x"],
    ["private 10", "http://10.0.0.5/x"],
    ["private 172", "http://172.16.0.1/x"],
    ["private 192", "http://192.168.1.1/x"],
    ["link-local", "http://169.254.169.254/latest/meta-data"],
    ["internal tld", "http://api.internal/x"],
  ])("rejects %s", (_label, value) => {
    expect(() => validateUrl(value as unknown)).toThrow(InvalidUrlError);
  });

  it("rejects URLs longer than maxLength", () => {
    const long = "https://example.com/" + "a".repeat(3000);
    expect(() => validateUrl(long)).toThrow(InvalidUrlError);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @url-shortener/engine test`
Expected: FAIL (cannot find module).

- [ ] **Step 4: Implement `libs/engine/src/validation/url-validator.ts`**

```ts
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
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @url-shortener/engine test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add libs/engine/src/validation libs/engine/package.json
git commit -m "feat(engine): URL validator with scheme + SSRF + length guards"
```

---

## Task 4: Rate limiter (port + in-memory token bucket)

**Files:**
- Create: `libs/engine/src/ports/rate-limiter.ts`
- Create: `libs/engine/src/ratelimit/in-memory-rate-limiter.ts`
- Create: `libs/engine/src/ratelimit/in-memory-rate-limiter.test.ts`

**Interfaces:**
- Consumes: `RateLimitError`.
- Produces:
  - `interface RateLimiter { check(key: string): void }` (throws `RateLimitError` when exceeded)
  - `function createInMemoryRateLimiter(opts: { capacity: number; windowMs: number; now?: () => number }): RateLimiter`
  - Token-bucket: `capacity` tokens refill fully over `windowMs`; each `check` consumes one; injectable `now` for tests.

- [ ] **Step 1: Create port `libs/engine/src/ports/rate-limiter.ts`**

```ts
export interface RateLimiter {
  /** Consume one unit for `key`. Throws RateLimitError when the limit is exceeded. */
  check(key: string): void;
}
```

- [ ] **Step 2: Write failing test `libs/engine/src/ratelimit/in-memory-rate-limiter.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { createInMemoryRateLimiter } from "./in-memory-rate-limiter";
import { RateLimitError } from "../domain/errors";

describe("createInMemoryRateLimiter", () => {
  it("allows up to capacity, then throws", () => {
    const rl = createInMemoryRateLimiter({ capacity: 3, windowMs: 60_000 });
    rl.check("ip");
    rl.check("ip");
    rl.check("ip");
    expect(() => rl.check("ip")).toThrow(RateLimitError);
  });

  it("tracks keys independently", () => {
    const rl = createInMemoryRateLimiter({ capacity: 1, windowMs: 60_000 });
    rl.check("a");
    rl.check("b");
    expect(() => rl.check("a")).toThrow(RateLimitError);
  });

  it("refills over the window", () => {
    let t = 0;
    const rl = createInMemoryRateLimiter({
      capacity: 2,
      windowMs: 1000,
      now: () => t,
    });
    rl.check("ip");
    rl.check("ip");
    expect(() => rl.check("ip")).toThrow(RateLimitError);
    t = 1000; // full window elapsed → fully refilled
    rl.check("ip");
    rl.check("ip");
    expect(() => rl.check("ip")).toThrow(RateLimitError);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @url-shortener/engine test`
Expected: FAIL (cannot find module).

- [ ] **Step 4: Implement `libs/engine/src/ratelimit/in-memory-rate-limiter.ts`**

```ts
import type { RateLimiter } from "../ports/rate-limiter";
import { RateLimitError } from "../domain/errors";

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export function createInMemoryRateLimiter(opts: {
  capacity: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter {
  const { capacity, windowMs } = opts;
  const now = opts.now ?? (() => Date.now());
  const refillPerMs = capacity / windowMs;
  const buckets = new Map<string, Bucket>();

  return {
    check(key: string): void {
      const t = now();
      const bucket = buckets.get(key) ?? { tokens: capacity, updatedAt: t };
      const elapsed = t - bucket.updatedAt;
      bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerMs);
      bucket.updatedAt = t;

      if (bucket.tokens < 1) {
        buckets.set(key, bucket);
        throw new RateLimitError();
      }
      bucket.tokens -= 1;
      buckets.set(key, bucket);
    },
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @url-shortener/engine test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add libs/engine/src/ports/rate-limiter.ts libs/engine/src/ratelimit
git commit -m "feat(engine): rate limiter port + in-memory token bucket"
```

---

## Task 5: Repository port + in-memory fake

**Files:**
- Create: `libs/engine/src/ports/url-repository.ts`
- Create: `libs/engine/src/testing/in-memory-url-repository.ts`
- Create: `libs/engine/src/testing/in-memory-url-repository.test.ts`

**Interfaces:**
- Consumes: `ShortenedUrl`, `UrlWithStats`, `ClickInput`, `CodeCollisionError`.
- Produces:
  - ```ts
    interface UrlRepository {
      save(input: { code: string; url: string }): Promise<ShortenedUrl>;
      findByCode(code: string): Promise<ShortenedUrl | null>;
      findByUrl(url: string): Promise<ShortenedUrl | null>;
      listWithStats(): Promise<UrlWithStats[]>;
      recordClick(urlId: string, input: ClickInput): Promise<void>;
    }
    ```
    `save` throws `CodeCollisionError` if `code` already exists.
  - `class InMemoryUrlRepository implements UrlRepository` (test double + reference impl).

- [ ] **Step 1: Create port `libs/engine/src/ports/url-repository.ts`**

```ts
import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";

export interface UrlRepository {
  /** Persist a new short URL. Throws CodeCollisionError if `code` is taken. */
  save(input: { code: string; url: string }): Promise<ShortenedUrl>;
  findByCode(code: string): Promise<ShortenedUrl | null>;
  findByUrl(url: string): Promise<ShortenedUrl | null>;
  /** All URLs with their click counts, newest first. */
  listWithStats(): Promise<UrlWithStats[]>;
  recordClick(urlId: string, input: ClickInput): Promise<void>;
}
```

- [ ] **Step 2: Write failing test `libs/engine/src/testing/in-memory-url-repository.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { InMemoryUrlRepository } from "./in-memory-url-repository";
import { CodeCollisionError } from "../domain/errors";

describe("InMemoryUrlRepository", () => {
  it("saves and finds by code and url", async () => {
    const repo = new InMemoryUrlRepository();
    const saved = await repo.save({ code: "abc123", url: "https://a.com" });
    expect(saved.code).toBe("abc123");
    expect(saved.id).toBeTruthy();
    expect(await repo.findByCode("abc123")).toMatchObject({ url: "https://a.com" });
    expect(await repo.findByUrl("https://a.com")).toMatchObject({ code: "abc123" });
  });

  it("returns null for misses", async () => {
    const repo = new InMemoryUrlRepository();
    expect(await repo.findByCode("nope")).toBeNull();
    expect(await repo.findByUrl("https://nope.com")).toBeNull();
  });

  it("throws CodeCollisionError on duplicate code", async () => {
    const repo = new InMemoryUrlRepository();
    await repo.save({ code: "dup", url: "https://a.com" });
    await expect(repo.save({ code: "dup", url: "https://b.com" })).rejects.toThrow(
      CodeCollisionError
    );
  });

  it("records clicks and reports counts, newest first", async () => {
    const repo = new InMemoryUrlRepository();
    const a = await repo.save({ code: "a", url: "https://a.com" });
    await repo.save({ code: "b", url: "https://b.com" });
    await repo.recordClick(a.id, { referrer: null, userAgent: null });
    await repo.recordClick(a.id, {});
    const stats = await repo.listWithStats();
    expect(stats.map((s) => s.code)).toEqual(["b", "a"]);
    expect(stats.find((s) => s.code === "a")!.clickCount).toBe(2);
    expect(stats.find((s) => s.code === "b")!.clickCount).toBe(0);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @url-shortener/engine test`
Expected: FAIL (cannot find module).

- [ ] **Step 4: Implement `libs/engine/src/testing/in-memory-url-repository.ts`**

```ts
import type { UrlRepository } from "../ports/url-repository";
import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";
import { CodeCollisionError } from "../domain/errors";

export class InMemoryUrlRepository implements UrlRepository {
  private urls: ShortenedUrl[] = [];
  private clicks: { urlId: string }[] = [];
  private seq = 0;

  async save(input: { code: string; url: string }): Promise<ShortenedUrl> {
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
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter @url-shortener/engine test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add libs/engine/src/ports/url-repository.ts libs/engine/src/testing
git commit -m "feat(engine): UrlRepository port + in-memory fake"
```

---

## Task 6: UrlShortenerService

**Files:**
- Create: `libs/engine/src/services/url-shortener.ts`
- Create: `libs/engine/src/services/url-shortener.test.ts`

**Interfaces:**
- Consumes: `UrlRepository`, `CodeGenerator`, `RateLimiter`, `validateUrl`, `ShortenedUrl`, `UrlWithStats`, `ClickInput`, `CodeNotFoundError`, `CodeCollisionError`.
- Produces:
  - ```ts
    class UrlShortenerService {
      constructor(deps: {
        repo: UrlRepository;
        codeGenerator: CodeGenerator;
        rateLimiter: RateLimiter;
        maxRetries?: number;      // default 5
        maxUrlLength?: number;    // default MAX_URL_LENGTH
      });
      shorten(input: { url: unknown; clientKey: string }): Promise<ShortenedUrl>;
      resolve(code: string, click: ClickInput): Promise<string>; // returns target URL
      list(): Promise<UrlWithStats[]>;
    }
    ```
  - Behavior: `shorten` = rate-limit → validate → dedup(`findByUrl`) → generate+save with collision retry (≤ maxRetries, else `CodeCollisionError`). `resolve` = `findByCode` (null → `CodeNotFoundError`) → `recordClick` (swallow its errors) → return url. `list` = `repo.listWithStats()`.

- [ ] **Step 1: Write failing test `libs/engine/src/services/url-shortener.test.ts`**

```ts
import { describe, it, expect, vi } from "vitest";
import { UrlShortenerService } from "./url-shortener";
import { InMemoryUrlRepository } from "../testing/in-memory-url-repository";
import { createInMemoryRateLimiter } from "../ratelimit/in-memory-rate-limiter";
import {
  CodeCollisionError,
  CodeNotFoundError,
  InvalidUrlError,
  RateLimitError,
} from "../domain/errors";
import type { CodeGenerator } from "../code/code-generator";

function fixedGenerator(...codes: string[]): CodeGenerator {
  const queue = [...codes];
  return { generate: () => queue.shift() ?? "fallback" };
}

function build(overrides?: {
  codeGenerator?: CodeGenerator;
  capacity?: number;
  maxRetries?: number;
}) {
  const repo = new InMemoryUrlRepository();
  const rateLimiter = createInMemoryRateLimiter({
    capacity: overrides?.capacity ?? 100,
    windowMs: 60_000,
  });
  const service = new UrlShortenerService({
    repo,
    codeGenerator: overrides?.codeGenerator ?? fixedGenerator("code1"),
    rateLimiter,
    maxRetries: overrides?.maxRetries,
  });
  return { repo, service };
}

describe("UrlShortenerService.shorten", () => {
  it("creates a short url", async () => {
    const { service } = build();
    const result = await service.shorten({
      url: "https://example.com",
      clientKey: "ip",
    });
    expect(result.code).toBe("code1");
    expect(result.url).toBe("https://example.com");
  });

  it("is idempotent for the same url (dedup)", async () => {
    const { service } = build({ codeGenerator: fixedGenerator("code1", "code2") });
    const first = await service.shorten({ url: "https://example.com", clientKey: "ip" });
    const second = await service.shorten({ url: "https://example.com", clientKey: "ip" });
    expect(second.code).toBe(first.code);
  });

  it("rejects invalid urls", async () => {
    const { service } = build();
    await expect(
      service.shorten({ url: "javascript:alert(1)", clientKey: "ip" })
    ).rejects.toThrow(InvalidUrlError);
  });

  it("enforces the rate limit", async () => {
    const { service } = build({ capacity: 1 });
    await service.shorten({ url: "https://a.com", clientKey: "ip" });
    await expect(
      service.shorten({ url: "https://b.com", clientKey: "ip" })
    ).rejects.toThrow(RateLimitError);
  });

  it("retries on code collision then succeeds", async () => {
    const { repo, service } = build({
      codeGenerator: fixedGenerator("taken", "fresh"),
    });
    await repo.save({ code: "taken", url: "https://other.com" });
    const result = await service.shorten({ url: "https://new.com", clientKey: "ip" });
    expect(result.code).toBe("fresh");
  });

  it("gives up after maxRetries collisions", async () => {
    const { repo, service } = build({
      codeGenerator: fixedGenerator("x", "x", "x"),
      maxRetries: 2,
    });
    await repo.save({ code: "x", url: "https://other.com" });
    await expect(
      service.shorten({ url: "https://new.com", clientKey: "ip" })
    ).rejects.toThrow(CodeCollisionError);
  });
});

describe("UrlShortenerService.resolve", () => {
  it("returns the url and records a click", async () => {
    const { repo, service } = build();
    await service.shorten({ url: "https://example.com", clientKey: "ip" });
    const url = await service.resolve("code1", { referrer: "r", userAgent: "ua" });
    expect(url).toBe("https://example.com");
    const stats = await repo.listWithStats();
    expect(stats[0].clickCount).toBe(1);
  });

  it("throws CodeNotFoundError for unknown code", async () => {
    const { service } = build();
    await expect(service.resolve("nope", {})).rejects.toThrow(CodeNotFoundError);
  });

  it("still redirects if click recording fails", async () => {
    const { repo, service } = build();
    await service.shorten({ url: "https://example.com", clientKey: "ip" });
    vi.spyOn(repo, "recordClick").mockRejectedValueOnce(new Error("db down"));
    const url = await service.resolve("code1", {});
    expect(url).toBe("https://example.com");
  });
});

describe("UrlShortenerService.list", () => {
  it("returns stats", async () => {
    const { service } = build({ codeGenerator: fixedGenerator("a", "b") });
    await service.shorten({ url: "https://a.com", clientKey: "ip" });
    await service.shorten({ url: "https://b.com", clientKey: "ip" });
    const list = await service.list();
    expect(list).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @url-shortener/engine test`
Expected: FAIL (cannot find module).

- [ ] **Step 3: Implement `libs/engine/src/services/url-shortener.ts`**

```ts
import type { UrlRepository } from "../ports/url-repository";
import type { RateLimiter } from "../ports/rate-limiter";
import type { CodeGenerator } from "../code/code-generator";
import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";
import { CodeCollisionError, CodeNotFoundError } from "../domain/errors";
import { MAX_URL_LENGTH, validateUrl } from "../validation/url-validator";

export class UrlShortenerService {
  private readonly repo: UrlRepository;
  private readonly codeGenerator: CodeGenerator;
  private readonly rateLimiter: RateLimiter;
  private readonly maxRetries: number;
  private readonly maxUrlLength: number;

  constructor(deps: {
    repo: UrlRepository;
    codeGenerator: CodeGenerator;
    rateLimiter: RateLimiter;
    maxRetries?: number;
    maxUrlLength?: number;
  }) {
    this.repo = deps.repo;
    this.codeGenerator = deps.codeGenerator;
    this.rateLimiter = deps.rateLimiter;
    this.maxRetries = deps.maxRetries ?? 5;
    this.maxUrlLength = deps.maxUrlLength ?? MAX_URL_LENGTH;
  }

  async shorten(input: { url: unknown; clientKey: string }): Promise<ShortenedUrl> {
    this.rateLimiter.check(input.clientKey);
    const url = validateUrl(input.url, { maxLength: this.maxUrlLength });

    const existing = await this.repo.findByUrl(url);
    if (existing) return existing;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const code = this.codeGenerator.generate();
      try {
        return await this.repo.save({ code, url });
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @url-shortener/engine test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add libs/engine/src/services
git commit -m "feat(engine): UrlShortenerService (dedup, retry, rate limit, safe click logging)"
```

---

## Task 7: Config loader

**Files:**
- Create: `libs/engine/src/config.ts`
- Create: `libs/engine/src/config.test.ts`

**Interfaces:**
- Consumes: `zod`.
- Produces:
  - ```ts
    interface AppConfig {
      databaseUrl: string;
      publicUrl: string;
      rateLimit: { capacity: number; windowMs: number };
      code: { alphabet?: string; length: number };
      maxUrlLength: number;
    }
    function loadConfig(env?: Record<string, string | undefined>): AppConfig;
    ```
  - Defaults: rateLimit `{ capacity: 10, windowMs: 60_000 }`, code length `7`, maxUrlLength `2048`. `DATABASE_URL` required; `PUBLIC_URL` required.

- [ ] **Step 1: Write failing test `libs/engine/src/config.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("parses required env with defaults", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      PUBLIC_URL: "http://localhost:3300",
    });
    expect(cfg.databaseUrl).toContain("postgres://");
    expect(cfg.publicUrl).toBe("http://localhost:3300");
    expect(cfg.rateLimit.capacity).toBe(10);
    expect(cfg.code.length).toBe(7);
    expect(cfg.maxUrlLength).toBe(2048);
  });

  it("throws when DATABASE_URL is missing", () => {
    expect(() => loadConfig({ PUBLIC_URL: "http://x" })).toThrow();
  });

  it("throws when PUBLIC_URL is missing", () => {
    expect(() => loadConfig({ DATABASE_URL: "postgres://x" })).toThrow();
  });

  it("reads optional overrides", () => {
    const cfg = loadConfig({
      DATABASE_URL: "postgres://x",
      PUBLIC_URL: "http://x",
      RATE_LIMIT_CAPACITY: "5",
      RATE_LIMIT_WINDOW_MS: "1000",
      CODE_LENGTH: "9",
    });
    expect(cfg.rateLimit.capacity).toBe(5);
    expect(cfg.rateLimit.windowMs).toBe(1000);
    expect(cfg.code.length).toBe(9);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @url-shortener/engine test`
Expected: FAIL.

- [ ] **Step 3: Implement `libs/engine/src/config.ts`**

```ts
import { z } from "zod";

export interface AppConfig {
  databaseUrl: string;
  publicUrl: string;
  rateLimit: { capacity: number; windowMs: number };
  code: { alphabet?: string; length: number };
  maxUrlLength: number;
}

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PUBLIC_URL: z.string().min(1),
  RATE_LIMIT_CAPACITY: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  CODE_LENGTH: z.coerce.number().int().min(4).max(32).default(7),
  MAX_URL_LENGTH: z.coerce.number().int().positive().default(2048),
});

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = schema.parse(env);
  return {
    databaseUrl: parsed.DATABASE_URL,
    publicUrl: parsed.PUBLIC_URL,
    rateLimit: { capacity: parsed.RATE_LIMIT_CAPACITY, windowMs: parsed.RATE_LIMIT_WINDOW_MS },
    code: { length: parsed.CODE_LENGTH },
    maxUrlLength: parsed.MAX_URL_LENGTH,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @url-shortener/engine test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add libs/engine/src/config.ts
git commit -m "feat(engine): config loader with zod-validated env"
```

---

## Task 8: Drizzle schema + client

**Files:**
- Create: `libs/engine/src/db/schema.ts`
- Create: `libs/engine/src/db/client.ts`
- Create: `libs/engine/drizzle.config.ts`

**Interfaces:**
- Consumes: `drizzle-orm`, `pg`.
- Produces:
  - `schema.ts`: `urls` and `clicks` pgTables (exports `urls`, `clicks`).
  - `client.ts`: `function createDb(databaseUrl: string): { db: NodePgDatabase<typeof schema>; pool: Pool }`.
  - `drizzle.config.ts`: drizzle-kit config for migration generation.

- [ ] **Step 1: Install deps**

Run:
```bash
pnpm --filter @url-shortener/engine add drizzle-orm@^0.44 pg@^8.13
pnpm --filter @url-shortener/engine add -D drizzle-kit@^0.31 @types/pg@^8.11
```

- [ ] **Step 2: Create `libs/engine/src/db/schema.ts`**

```ts
import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";

export const urls = pgTable("urls", {
  id: uuid("id").primaryKey(),
  code: text("code").notNull().unique(),
  url: text("url").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clicks = pgTable(
  "clicks",
  {
    id: uuid("id").primaryKey(),
    urlId: uuid("url_id")
      .notNull()
      .references(() => urls.id, { onDelete: "cascade" }),
    clickedAt: timestamp("clicked_at", { withTimezone: true }).notNull().defaultNow(),
    referrer: text("referrer"),
    userAgent: text("user_agent"),
  },
  (table) => [index("clicks_url_id_idx").on(table.urlId)]
);
```

- [ ] **Step 3: Create `libs/engine/src/db/client.ts`**

```ts
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

export function createDb(databaseUrl: string): { db: Database; pool: Pool } {
  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool, { schema });
  return { db, pool };
}
```

- [ ] **Step 4: Create `libs/engine/drizzle.config.ts`**

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/urlshortener",
  },
});
```

- [ ] **Step 5: Typecheck + commit**

Run: `pnpm --filter @url-shortener/engine typecheck`
Expected: pass.
```bash
git add libs/engine/src/db libs/engine/drizzle.config.ts libs/engine/package.json
git commit -m "feat(engine): drizzle schema + pg client + drizzle-kit config"
```

---

## Task 9: DrizzleUrlRepository (tested with pg-mem)

**Files:**
- Create: `libs/engine/src/db/drizzle-url-repository.ts`
- Create: `libs/engine/src/db/drizzle-url-repository.test.ts`
- Create: `libs/engine/src/db/test-db.ts` (pg-mem harness for tests)

**Interfaces:**
- Consumes: `Database`, `urls`, `clicks`, `UrlRepository`, `ShortenedUrl`, `UrlWithStats`, `ClickInput`, `CodeCollisionError`.
- Produces:
  - `class DrizzleUrlRepository implements UrlRepository` — constructor `(db: Database)`. Generates ids with `crypto.randomUUID()`. Maps Postgres unique-violation (code 23505) on `code` to `CodeCollisionError`.
  - `function createTestDb(): { db: Database }` — pg-mem-backed Drizzle db with tables created.

- [ ] **Step 1: Install pg-mem**

Run: `pnpm --filter @url-shortener/engine add -D pg-mem@^3.0`

- [ ] **Step 2: Create pg-mem harness `libs/engine/src/db/test-db.ts`**

```ts
import { newDb } from "pg-mem";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import type { Database } from "./client";

/** Build an in-memory Postgres (pg-mem) Drizzle db with the app tables created. */
export function createTestDb(): { db: Database } {
  const mem = newDb();
  mem.public.none(`
    create table urls (
      id uuid primary key,
      code text not null unique,
      url text not null,
      created_at timestamptz not null default now()
    );
    create table clicks (
      id uuid primary key,
      url_id uuid not null references urls(id) on delete cascade,
      clicked_at timestamptz not null default now(),
      referrer text,
      user_agent text
    );
    create index clicks_url_id_idx on clicks(url_id);
  `);
  const { Pool } = mem.adapters.createPg();
  const db = drizzle(new Pool(), { schema }) as unknown as Database;
  return { db };
}
```

- [ ] **Step 3: Write failing test `libs/engine/src/db/drizzle-url-repository.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { DrizzleUrlRepository } from "./drizzle-url-repository";
import { createTestDb } from "./test-db";
import { CodeCollisionError } from "../domain/errors";

function build() {
  const { db } = createTestDb();
  return new DrizzleUrlRepository(db);
}

describe("DrizzleUrlRepository", () => {
  it("saves and finds by code and url", async () => {
    const repo = build();
    const saved = await repo.save({ code: "abc123", url: "https://a.com" });
    expect(saved.id).toBeTruthy();
    expect(await repo.findByCode("abc123")).toMatchObject({ url: "https://a.com" });
    expect(await repo.findByUrl("https://a.com")).toMatchObject({ code: "abc123" });
  });

  it("returns null for misses", async () => {
    const repo = build();
    expect(await repo.findByCode("nope")).toBeNull();
    expect(await repo.findByUrl("https://nope.com")).toBeNull();
  });

  it("maps duplicate code to CodeCollisionError", async () => {
    const repo = build();
    await repo.save({ code: "dup", url: "https://a.com" });
    await expect(repo.save({ code: "dup", url: "https://b.com" })).rejects.toThrow(
      CodeCollisionError
    );
  });

  it("records clicks and reports counts newest-first", async () => {
    const repo = build();
    const a = await repo.save({ code: "a", url: "https://a.com" });
    await repo.save({ code: "b", url: "https://b.com" });
    await repo.recordClick(a.id, { referrer: "ref", userAgent: "ua" });
    await repo.recordClick(a.id, {});
    const stats = await repo.listWithStats();
    expect(stats.find((s) => s.code === "a")!.clickCount).toBe(2);
    expect(stats.find((s) => s.code === "b")!.clickCount).toBe(0);
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `pnpm --filter @url-shortener/engine test`
Expected: FAIL (cannot find module).

- [ ] **Step 5: Implement `libs/engine/src/db/drizzle-url-repository.ts`**

```ts
import { eq, sql } from "drizzle-orm";
import type { Database } from "./client";
import { urls, clicks } from "./schema";
import type { UrlRepository } from "../ports/url-repository";
import type { ShortenedUrl, UrlWithStats } from "../domain/shortened-url";
import type { ClickInput } from "../domain/click";
import { CodeCollisionError } from "../domain/errors";

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "23505"
  );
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
      if (isUniqueViolation(err)) throw new CodeCollisionError();
      throw err;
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
      .groupBy(urls.id)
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
```

- [ ] **Step 6: Run test to verify it passes**

Run: `pnpm --filter @url-shortener/engine test`
Expected: PASS. (If pg-mem chokes on `count()` typing/returning, verify the SQL harness in `test-db.ts` matches; adjust the raw `create table` DDL, not the production schema.)

- [ ] **Step 7: Commit**

```bash
git add libs/engine/src/db libs/engine/package.json
git commit -m "feat(engine): DrizzleUrlRepository + pg-mem integration tests"
```

---

## Task 10: Migration runner + generated migration + engine barrel export

**Files:**
- Create: `libs/engine/src/db/migrate.ts`
- Create: `libs/engine/drizzle/` (generated by drizzle-kit)
- Rewrite: `libs/engine/src/index.ts`
- Delete: `libs/engine/src/base-url.ts`, `libs/engine/src/shortened-url.ts`, `libs/engine/src/smoke.test.ts`

**Interfaces:**
- Produces:
  - `async function runMigrations(databaseUrl: string): Promise<void>` — applies `./drizzle` migrations then closes the pool.
  - Public engine surface via `index.ts` (see Step 3).

- [ ] **Step 1: Generate the migration**

Run:
```bash
pnpm --filter @url-shortener/engine exec drizzle-kit generate
```
Expected: creates `libs/engine/drizzle/0000_*.sql` + meta. (No DB connection needed for `generate`.)

- [ ] **Step 2: Create `libs/engine/src/db/migrate.ts`**

```ts
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createDb } from "./client";

export async function runMigrations(databaseUrl: string): Promise<void> {
  const { db, pool } = createDb(databaseUrl);
  const migrationsFolder = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../drizzle"
  );
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}
```

- [ ] **Step 3: Rewrite `libs/engine/src/index.ts`**

```ts
// Domain
export type { ShortenedUrl, UrlWithStats } from "./domain/shortened-url";
export type { Click, ClickInput } from "./domain/click";
export {
  InvalidUrlError,
  CodeNotFoundError,
  RateLimitError,
  CodeCollisionError,
} from "./domain/errors";

// Ports
export type { UrlRepository } from "./ports/url-repository";
export type { RateLimiter } from "./ports/rate-limiter";

// Code generation, validation, rate limiting
export { createCodeGenerator, type CodeGenerator } from "./code/code-generator";
export { validateUrl, MAX_URL_LENGTH } from "./validation/url-validator";
export { createInMemoryRateLimiter } from "./ratelimit/in-memory-rate-limiter";

// Service
export { UrlShortenerService } from "./services/url-shortener";

// Config
export { loadConfig, type AppConfig } from "./config";

// Persistence
export { createDb, type Database } from "./db/client";
export { DrizzleUrlRepository } from "./db/drizzle-url-repository";
export { runMigrations } from "./db/migrate";
```

- [ ] **Step 4: Delete obsolete starter files**

```bash
git rm libs/engine/src/base-url.ts libs/engine/src/shortened-url.ts libs/engine/src/smoke.test.ts
```

- [ ] **Step 5: Typecheck + test + commit**

Run: `pnpm --filter @url-shortener/engine typecheck && pnpm --filter @url-shortener/engine test`
Expected: pass; the web app will not typecheck yet (it still imports removed symbols) — that is fixed in Task 12+.
```bash
git add libs/engine/src/db/migrate.ts libs/engine/drizzle libs/engine/src/index.ts
git commit -m "feat(engine): migration runner, generated migration, public barrel export"
```

---

## Task 11: Web dependencies + cn util + shadcn primitives + dark theme

**Files:**
- Create: `applications/web/app/lib/utils.ts`
- Create: `applications/web/app/components/ui/button.tsx`
- Create: `applications/web/app/components/ui/input.tsx`
- Create: `applications/web/app/components/ui/card.tsx`
- Create: `applications/web/app/components/ui/badge.tsx`
- Create: `applications/web/app/components/ui/table.tsx`
- Rewrite: `applications/web/app/app.css`

**Interfaces:**
- Produces: `cn(...)`; `Button`, `Input`, `Card`/`CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`, `Badge`, `Table`/`TableHeader`/`TableBody`/`TableRow`/`TableHead`/`TableCell`.

- [ ] **Step 1: Install deps**

Run:
```bash
pnpm --filter web add clsx@^2.1 tailwind-merge@^3.6 class-variance-authority@^0.7 @radix-ui/react-slot@^1.3 lucide-react sonner@^1.7
```
(Take the resolver's `lucide-react` version.)

- [ ] **Step 2: Create `applications/web/app/lib/utils.ts`**

```ts
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

- [ ] **Step 3: Rewrite `applications/web/app/app.css` (dark-only shadcn tokens, Tailwind v4)**

```css
@import "tailwindcss";

@theme {
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji",
    "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji";

  --color-background: oklch(0.145 0 0);
  --color-foreground: oklch(0.985 0 0);
  --color-card: oklch(0.205 0 0);
  --color-card-foreground: oklch(0.985 0 0);
  --color-primary: oklch(0.922 0 0);
  --color-primary-foreground: oklch(0.205 0 0);
  --color-secondary: oklch(0.269 0 0);
  --color-secondary-foreground: oklch(0.985 0 0);
  --color-muted: oklch(0.269 0 0);
  --color-muted-foreground: oklch(0.708 0 0);
  --color-accent: oklch(0.269 0 0);
  --color-accent-foreground: oklch(0.985 0 0);
  --color-destructive: oklch(0.577 0.245 27.325);
  --color-destructive-foreground: oklch(0.985 0 0);
  --color-border: oklch(0.269 0 0);
  --color-input: oklch(0.269 0 0);
  --color-ring: oklch(0.556 0 0);
  --radius: 0.625rem;
}

html {
  color-scheme: dark;
}

body {
  @apply bg-background text-foreground;
  font-family: var(--font-sans);
}
```

- [ ] **Step 4: Create `applications/web/app/components/ui/button.tsx`**

```tsx
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground shadow hover:bg-primary/90",
        secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        outline: "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 py-2",
        lg: "h-11 px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
```

> The `~` alias resolves to `applications/web/app` (already configured via `vite-tsconfig-paths` + `applications/web/tsconfig.json` `paths`). Verify that alias exists; if not, add `"~/*": ["./app/*"]` to the web tsconfig `compilerOptions.paths` and confirm at Step 9.

- [ ] **Step 5: Create `applications/web/app/components/ui/input.tsx`**

```tsx
import * as React from "react";
import { cn } from "~/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export { Input };
```

- [ ] **Step 6: Create `applications/web/app/components/ui/card.tsx`**

```tsx
import * as React from "react";
import { cn } from "~/lib/utils";

function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-border bg-card text-card-foreground shadow", className)} {...props} />;
}
function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5 p-6", className)} {...props} />;
}
function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("font-semibold leading-none tracking-tight", className)} {...props} />;
}
function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("p-6 pt-0", className)} {...props} />;
}
function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex items-center p-6 pt-0", className)} {...props} />;
}

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter };
```

- [ ] **Step 7: Create `applications/web/app/components/ui/badge.tsx`**

```tsx
import * as React from "react";
import { cn } from "~/lib/utils";

function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border border-transparent bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground",
        className
      )}
      {...props}
    />
  );
}

export { Badge };
```

- [ ] **Step 8: Create `applications/web/app/components/ui/table.tsx`**

```tsx
import * as React from "react";
import { cn } from "~/lib/utils";

function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="relative w-full overflow-x-auto">
      <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  );
}
function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return <thead className={cn("[&_tr]:border-b [&_tr]:border-border", className)} {...props} />;
}
function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />;
}
function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return <tr className={cn("border-b border-border transition-colors hover:bg-muted/50", className)} {...props} />;
}
function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return <th className={cn("h-10 px-3 text-left align-middle font-medium text-muted-foreground", className)} {...props} />;
}
function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return <td className={cn("p-3 align-middle", className)} {...props} />;
}

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell };
```

- [ ] **Step 9: Typecheck web components + commit**

Run: `pnpm --filter web exec tsc --noEmit`
Expected: components typecheck (routes may still error — fixed later). If `~` alias errors, apply the Step 4 note.
```bash
git add applications/web/app/lib applications/web/app/components applications/web/app/app.css applications/web/package.json
git commit -m "feat(web): cn util, shadcn primitives, dark theme tokens"
```

---

## Task 12: Composition root (services.server.ts) + boot migrations

**Files:**
- Create: `applications/web/app/lib/services.server.ts`
- Modify: `applications/web/package.json` (start script runs migrations first)
- Create: `applications/web/app/entry.server-migrate.ts` — see note; simpler: run migrations in the composition root once.

**Interfaces:**
- Consumes: engine `loadConfig`, `createDb`, `DrizzleUrlRepository`, `createCodeGenerator`, `createInMemoryRateLimiter`, `UrlShortenerService`, `runMigrations`.
- Produces:
  - `function getService(): UrlShortenerService` — lazy singleton.
  - `function getPublicBaseUrl(): string` — `${publicUrl}/s`.
  - `async function ensureMigrated(): Promise<void>` — runs migrations once per process.

- [ ] **Step 1: Create `applications/web/app/lib/services.server.ts`**

```ts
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
```

> Migrations run on first request via `ensureMigrated()` (called in loaders/actions before service use). This avoids a separate entrypoint and works under `react-router-serve`. Delete the placeholder `entry.server-migrate.ts` idea — not needed.

- [ ] **Step 2: Typecheck + commit**

Run: `pnpm --filter web exec tsc --noEmit`
Expected: `services.server.ts` typechecks (routes still error).
```bash
git add applications/web/app/lib/services.server.ts
git commit -m "feat(web): composition root wiring engine + boot migrations"
```

---

## Task 13: Home route — shorten action + form UI

**Files:**
- Rewrite: `applications/web/app/routes/_index.tsx`
- Create: `applications/web/app/routes/_index.test.tsx`
- Modify: `applications/web/package.json` (add web test tooling)
- Create: `applications/web/vitest.config.ts`

**Interfaces:**
- Consumes: `getService`, `getPublicBaseUrl`, `ensureMigrated`, `clientKey`, engine error classes.
- Produces: `_index` route with `action` returning `{ ok: true; code; shortUrl } | { ok: false; error }` and a dark form UI.

- [ ] **Step 1: Install web test deps + create `applications/web/vitest.config.ts`**

Run:
```bash
pnpm --filter web add -D vitest@^3.2 @testing-library/react@^16.3 @testing-library/jest-dom@^6.9 happy-dom@^20
```
Create `applications/web/vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "happy-dom",
    include: ["app/**/*.test.{ts,tsx}"],
  },
});
```
Add to `applications/web/package.json` scripts: `"test": "vitest run"`.

- [ ] **Step 2: Write failing test `applications/web/app/routes/_index.test.tsx`**

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";

const shorten = vi.fn();
vi.mock("~/lib/services.server", () => ({
  getService: () => ({ shorten }),
  getPublicBaseUrl: () => "http://localhost:3300/s",
  ensureMigrated: () => Promise.resolve(),
  clientKey: () => "test-ip",
}));

import { action } from "./_index";
import { InvalidUrlError, RateLimitError } from "@url-shortener/engine";

function actionRequest(url: string) {
  const body = new URLSearchParams({ url });
  return new Request("http://localhost/", { method: "POST", body });
}

describe("_index action", () => {
  beforeEach(() => shorten.mockReset());

  it("returns the short url on success", async () => {
    shorten.mockResolvedValue({ code: "abc1234", url: "https://example.com" });
    const res = await action({ request: actionRequest("https://example.com") } as never);
    expect(res).toMatchObject({ ok: true, code: "abc1234" });
    expect((res as { shortUrl: string }).shortUrl).toBe("http://localhost:3300/s/abc1234");
  });

  it("returns a friendly error for invalid urls", async () => {
    shorten.mockRejectedValue(new InvalidUrlError("Only http and https URLs are allowed"));
    const res = await action({ request: actionRequest("javascript:alert(1)") } as never);
    expect(res).toMatchObject({ ok: false });
    expect((res as { error: string }).error).toMatch(/http and https/);
  });

  it("returns a friendly error when rate limited", async () => {
    shorten.mockRejectedValue(new RateLimitError());
    const res = await action({ request: actionRequest("https://example.com") } as never);
    expect(res).toMatchObject({ ok: false });
    expect((res as { error: string }).error).toMatch(/too many/i);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter web test`
Expected: FAIL (action not exported / old implementation).

- [ ] **Step 4: Rewrite `applications/web/app/routes/_index.tsx`**

```tsx
import { Form, Link, useActionData, useNavigation } from "react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { Route } from "./+types/_index";
import {
  getService,
  getPublicBaseUrl,
  ensureMigrated,
  clientKey,
} from "~/lib/services.server";
import { InvalidUrlError, RateLimitError } from "@url-shortener/engine";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "~/components/ui/card";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "URL Shortener" },
    { name: "description", content: "Shorten your URLs quickly and safely" },
  ];
}

type ActionResult =
  | { ok: true; code: string; shortUrl: string }
  | { ok: false; error: string };

export async function action({ request }: Route.ActionArgs): Promise<ActionResult> {
  await ensureMigrated();
  const formData = await request.formData();
  const url = formData.get("url");
  try {
    const result = await getService().shorten({ url, clientKey: clientKey(request) });
    return { ok: true, code: result.code, shortUrl: `${getPublicBaseUrl()}/${result.code}` };
  } catch (err) {
    if (err instanceof InvalidUrlError) return { ok: false, error: err.message };
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export default function Index() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting";
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (actionData?.ok) {
      toast.success("Short link created");
      formRef.current?.reset();
    } else if (actionData && !actionData.ok) {
      toast.error(actionData.error);
    }
  }, [actionData]);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-16">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">URL Shortener</h1>
        <p className="text-muted-foreground">Paste a long URL and get a short, shareable link.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Shorten a URL</CardTitle>
          <CardDescription>Only http and https links are supported.</CardDescription>
        </CardHeader>
        <CardContent>
          <Form ref={formRef} method="post" className="flex flex-col gap-3 sm:flex-row">
            <Input
              type="url"
              name="url"
              placeholder="https://example.com/very/long/path"
              required
              aria-label="URL to shorten"
              className="flex-1"
            />
            <Button type="submit" disabled={submitting}>
              {submitting ? "Shortening…" : "Shorten"}
            </Button>
          </Form>
          {actionData && !actionData.ok && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {actionData.error}
            </p>
          )}
        </CardContent>
      </Card>

      {actionData?.ok && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your short link</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-3">
            <a
              href={actionData.shortUrl}
              target="_blank"
              rel="noreferrer"
              className="break-all font-mono text-sm text-foreground underline underline-offset-4"
            >
              {actionData.shortUrl}
            </a>
            <CopyButton value={actionData.shortUrl} />
          </CardContent>
        </Card>
      )}

      <p className="text-center text-sm text-muted-foreground">
        <Link to="/urls" className="underline underline-offset-4">
          View all links &amp; stats
        </Link>
      </p>
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => {
        navigator.clipboard?.writeText(value);
        toast.success("Copied to clipboard");
      }}
    >
      Copy
    </Button>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter web test`
Expected: 3 passed.

- [ ] **Step 6: Commit**

```bash
git add applications/web/app/routes/_index.tsx applications/web/app/routes/_index.test.tsx applications/web/vitest.config.ts applications/web/package.json
git commit -m "feat(web): home route shorten action + dark form UI (tested)"
```

---

## Task 14: Redirect route — resolve loader

**Files:**
- Rewrite: `applications/web/app/routes/s.$code.tsx`
- Create: `applications/web/app/routes/s.$code.test.ts`

**Interfaces:**
- Consumes: `getService`, `ensureMigrated`, `CodeNotFoundError`.
- Produces: `loader` that redirects to the target URL, records a click, or throws a 404 `Response`.

- [ ] **Step 1: Write failing test `applications/web/app/routes/s.$code.test.ts`**

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const resolve = vi.fn();
vi.mock("~/lib/services.server", () => ({
  getService: () => ({ resolve }),
  ensureMigrated: () => Promise.resolve(),
}));

import { loader } from "./s.$code";
import { CodeNotFoundError } from "@url-shortener/engine";

function req() {
  return new Request("http://localhost/s/abc", {
    headers: { referer: "http://ref", "user-agent": "ua" },
  });
}

describe("s.$code loader", () => {
  beforeEach(() => resolve.mockReset());

  it("redirects to the resolved url", async () => {
    resolve.mockResolvedValue("https://example.com");
    const res = (await loader({
      request: req(),
      params: { code: "abc" },
    } as never)) as Response;
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.com");
    expect(resolve).toHaveBeenCalledWith("abc", { referrer: "http://ref", userAgent: "ua" });
  });

  it("throws a 404 Response for unknown codes", async () => {
    resolve.mockRejectedValue(new CodeNotFoundError());
    await expect(
      loader({ request: req(), params: { code: "nope" } } as never)
    ).rejects.toMatchObject({ status: 404 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter web test`
Expected: FAIL.

- [ ] **Step 3: Rewrite `applications/web/app/routes/s.$code.tsx`**

```ts
import { redirect } from "react-router";
import type { Route } from "./+types/s.$code";
import { getService, ensureMigrated } from "~/lib/services.server";
import { CodeNotFoundError } from "@url-shortener/engine";

export async function loader({ params, request }: Route.LoaderArgs) {
  await ensureMigrated();
  const { code } = params;
  try {
    const url = await getService().resolve(code, {
      referrer: request.headers.get("referer"),
      userAgent: request.headers.get("user-agent"),
    });
    return redirect(url);
  } catch (err) {
    if (err instanceof CodeNotFoundError) {
      throw new Response("Not Found", { status: 404 });
    }
    throw err;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter web test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add applications/web/app/routes/s.\$code.tsx applications/web/app/routes/s.\$code.test.ts
git commit -m "feat(web): redirect route resolves code, records click, 404s cleanly"
```

---

## Task 15: Stats route (/urls) + nav + route registration

**Files:**
- Create: `applications/web/app/routes/urls._index.tsx`
- Create: `applications/web/app/routes/urls._index.test.tsx`
- Modify: `applications/web/app/routes.ts`

**Interfaces:**
- Consumes: `getService`, `getPublicBaseUrl`, `ensureMigrated`.
- Produces: `/urls` route with a `loader` returning `{ items, baseUrl }` and a stats table.

- [ ] **Step 1: Register the route in `applications/web/app/routes.ts`**

```ts
import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/_index.tsx"),
  route("urls", "routes/urls._index.tsx"),
  route("s/:code", "routes/s.$code.tsx"),
] satisfies RouteConfig;
```

- [ ] **Step 2: Write failing test `applications/web/app/routes/urls._index.test.tsx`**

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";

const list = vi.fn();
vi.mock("~/lib/services.server", () => ({
  getService: () => ({ list }),
  getPublicBaseUrl: () => "http://localhost:3300/s",
  ensureMigrated: () => Promise.resolve(),
}));

import { loader } from "./urls._index";

describe("urls loader", () => {
  beforeEach(() => list.mockReset());

  it("returns items with the base url", async () => {
    list.mockResolvedValue([
      { code: "abc", url: "https://a.com", clickCount: 3, createdAt: new Date() },
    ]);
    const data = await loader({ request: new Request("http://localhost/urls") } as never);
    expect(data.baseUrl).toBe("http://localhost:3300/s");
    expect(data.items).toHaveLength(1);
    expect(data.items[0].clickCount).toBe(3);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter web test`
Expected: FAIL.

- [ ] **Step 4: Create `applications/web/app/routes/urls._index.tsx`**

```tsx
import { Link } from "react-router";
import type { Route } from "./+types/urls._index";
import { getService, getPublicBaseUrl, ensureMigrated } from "~/lib/services.server";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "~/components/ui/table";
import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "~/components/ui/card";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Links & stats · URL Shortener" }];
}

export async function loader(_: Route.LoaderArgs) {
  await ensureMigrated();
  const items = await getService().list();
  return { items, baseUrl: getPublicBaseUrl() };
}

export default function UrlsIndex({ loaderData }: Route.ComponentProps) {
  const { items, baseUrl } = loaderData;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-16">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Links &amp; stats</h1>
        <Link to="/" className="text-sm text-muted-foreground underline underline-offset-4">
          ← New link
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All shortened URLs</CardTitle>
          <CardDescription>{items.length} link{items.length === 1 ? "" : "s"}</CardDescription>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No links yet. <Link to="/" className="underline underline-offset-4">Create one</Link>.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Short</TableHead>
                  <TableHead>Original</TableHead>
                  <TableHead className="text-right">Clicks</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.code}>
                    <TableCell>
                      <a
                        href={`${baseUrl}/${item.code}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-sm underline underline-offset-4"
                      >
                        /s/{item.code}
                      </a>
                    </TableCell>
                    <TableCell className="max-w-[18rem] truncate text-muted-foreground">
                      <span title={item.url}>{item.url}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge>{item.clickCount}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm --filter web test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add applications/web/app/routes/urls._index.tsx applications/web/app/routes/urls._index.test.tsx applications/web/app/routes.ts
git commit -m "feat(web): /urls stats table route (tested)"
```

---

## Task 16: Root shell — header, Toaster, restyled ErrorBoundary

**Files:**
- Modify: `applications/web/app/root.tsx`
- Create: `applications/web/app/components/site-header.tsx`

**Interfaces:**
- Consumes: `sonner` `Toaster`, `Link`.
- Produces: dark app shell with a header on every page, a global `Toaster`, and a clean 404/error boundary.

- [ ] **Step 1: Create `applications/web/app/components/site-header.tsx`**

```tsx
import { Link } from "react-router";
import { LinkIcon } from "lucide-react";

export function SiteHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <LinkIcon className="size-4" />
          Shortly
        </Link>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
          <Link to="/" className="hover:text-foreground">Home</Link>
          <Link to="/urls" className="hover:text-foreground">Links</Link>
        </nav>
      </div>
    </header>
  );
}
```

> If `lucide-react` has no `LinkIcon` export in the installed version, use `import { Link2 as LinkIcon } from "lucide-react"`.

- [ ] **Step 2: Modify `applications/web/app/root.tsx`**

Replace the `Layout`, `App`, and `ErrorBoundary` bodies (keep imports/links, add the ones below):

```tsx
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  Link,
} from "react-router";
import { Toaster } from "sonner";
import type { Route } from "./+types/root";
import { SiteHeader } from "./components/site-header";
import "./app.css";

// keep existing `links` export unchanged

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="min-h-screen">
        {children}
        <Toaster theme="dark" richColors position="top-center" />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <>
      <SiteHeader />
      <main>
        <Outlet />
      </main>
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let detail = "An unexpected error occurred.";

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      title = "404 — Link not found";
      detail = "That short link doesn’t exist or has been removed.";
    } else {
      title = `${error.status}`;
      detail = error.statusText || detail;
    }
  } else if (import.meta.env.DEV && error instanceof Error) {
    detail = error.message;
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{detail}</p>
      <Link to="/" className="text-sm underline underline-offset-4">
        Back to home
      </Link>
    </div>
  );
}
```

- [ ] **Step 3: Typecheck + build + commit**

Run: `pnpm --filter web typecheck && pnpm --filter web exec react-router build`
Expected: typegen + tsc pass; production build succeeds.
```bash
git add applications/web/app/root.tsx applications/web/app/components/site-header.tsx
git commit -m "feat(web): dark app shell with header, toaster, restyled error boundary"
```

---

## Task 17: Docker + compose + env for Postgres

**Files:**
- Modify: `docker-compose.yml`
- Modify: `Dockerfile`
- Modify: `.env.example`
- Modify: `.dockerignore` (ensure it doesn't exclude `libs/engine/drizzle`)

**Interfaces:**
- Produces: `docker-compose up --build` runs Postgres + web with persistent data and boot migrations.

- [ ] **Step 1: Rewrite `docker-compose.yml`**

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: urlshortener
    volumes:
      - db-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d urlshortener"]
      interval: 5s
      timeout: 5s
      retries: 10

  web:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "3300:3000"
    environment:
      - NODE_ENV=production
      - PUBLIC_URL=http://localhost:3300
      - DATABASE_URL=postgres://postgres:postgres@db:5432/urlshortener
    depends_on:
      db:
        condition: service_healthy

volumes:
  db-data:
```

- [ ] **Step 2: Ensure Dockerfile ships migrations + engine src**

Confirm the `production` stage copies `libs/engine/src` (already present) and add the generated migrations. In `Dockerfile`, after `COPY libs/engine/src ./libs/engine/src`, add:
```dockerfile
COPY --from=build /app/libs/engine/drizzle ./libs/engine/drizzle
```
(The `build` stage runs `COPY . .`, so `libs/engine/drizzle` exists there.)

- [ ] **Step 3: Update `.env.example`**

```
# Application
NODE_ENV=development

# URL Shortener
# Dev = 5173, Docker prod = 3300
PUBLIC_URL=http://localhost:5173

# Postgres connection (Docker compose sets this automatically for the container)
DATABASE_URL=postgres://postgres:postgres@localhost:5432/urlshortener
```

- [ ] **Step 4: Verify `.dockerignore` keeps drizzle**

Read `.dockerignore`; ensure no rule excludes `drizzle/` or `libs/engine/drizzle`. If `**/dist` or similar is fine; do NOT add `drizzle`. No commit needed if unchanged.

- [ ] **Step 5: Build and run end-to-end**

Run: `docker-compose up --build -d`
Then verify:
```bash
sleep 8
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3300/         # 200
```
Create a link via the UI at `http://localhost:3300/`, follow it, then:
```bash
docker-compose restart web
sleep 5
```
Reload `http://localhost:3300/urls` → the link and its click count survive.

- [ ] **Step 6: Tear down + commit**

Run: `docker-compose down`
```bash
git add docker-compose.yml Dockerfile .env.example
git commit -m "feat: dockerize with postgres service, persistent volume, boot migrations"
```

---

## Task 18: Local dev DB script, README, submission, final verify

**Files:**
- Modify: `README.md`
- Modify: `CHALLENGE_SUBMISSION.md`
- Modify: root `package.json` (add `db:up` helper + `test` script)

**Interfaces:**
- Produces: accurate docs; `pnpm test` runs all package tests via turbo.

- [ ] **Step 1: Add root scripts to `package.json`**

In root `package.json` `scripts`, add:
```json
"test": "turbo test",
"db:up": "docker run --rm -d --name url-shortener-db -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=urlshortener -p 5432:5432 postgres:16-alpine",
"db:down": "docker rm -f url-shortener-db"
```

- [ ] **Step 2: Update `README.md`**

Replace the Local Setup + Docker Setup sections with:
```markdown
## Local Setup

```bash
pnpm install
cp .env.example .env          # PUBLIC_URL + DATABASE_URL
pnpm db:up                    # start a local Postgres on :5432 (Docker)
pnpm dev                      # web on http://localhost:5173
```

Open `http://localhost:5173`. Migrations run automatically on the first request.

## Docker Setup

```bash
docker-compose up --build
```

Open `http://localhost:3300`. Postgres runs as a compose service with a named
volume, so shortened links and click stats survive restarts.

## Testing

```bash
pnpm test        # all packages (engine unit + repo integration + web routes)
```
```

- [ ] **Step 3: Fill in `CHALLENGE_SUBMISSION.md`**

Write the four sections: **What I Did** (ports-&-adapters engine, Postgres+Drizzle behind `UrlRepository`, code generator, validation+SSRF, rate limiting, dedup, click stats, dark shadcn UI, Vitest across engine+repo+routes, Dockerized), **What I Would Do With More Time** (denormalized/cached counters, custom codes, per-link analytics, E2E tests, auth), **AI Usage** (Claude Code — brainstorming → spec → plan → execution; note example prompts), **Feedback**.

- [ ] **Step 4: Full verification**

Run:
```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```
Expected: all green.

- [ ] **Step 5: Docker smoke re-verify**

Run: `docker-compose up --build -d && sleep 10 && curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3300/ && docker-compose down`
Expected: `200`.

- [ ] **Step 6: Commit**

```bash
git add README.md CHALLENGE_SUBMISSION.md package.json
git commit -m "docs: update README + submission; add root test and db scripts"
```

---

## Self-Review Notes (author checklist — completed)

- **Spec coverage:** persistence (Tasks 8–10, 17); repository pattern (Tasks 5, 9); code generator (Task 2); validation+SSRF (Task 3); rate limiting (Task 4); dedup+max length (Tasks 3, 6); click stats (Tasks 5, 9, 15); typed errors→UI (Tasks 1, 13, 14, 16); loading states (Task 13); dark shadcn UI (Tasks 11, 13, 15, 16); separate /urls route (Task 15); Vitest full — engine units + service + pg-mem repo + route integration (Tasks 2–7, 9, 13–15); Docker + persistence (Task 17); engine typecheck-only + dir hierarchy (Tasks 0, 10); PUBLIC_URL port fix (Task 17); UUID in app layer (Task 9).
- **Placeholders:** none — every code step contains full code; every command has expected output.
- **Type consistency:** `UrlRepository`, `RateLimiter`, `CodeGenerator`, `UrlShortenerService`, `ShortenedUrl`/`UrlWithStats`/`ClickInput`, error class names, and `getService`/`getPublicBaseUrl`/`ensureMigrated`/`clientKey` signatures are consistent across producing and consuming tasks.
- **Known risk flags (resolve during execution, not blockers):** (a) `~` path alias existence in web tsconfig — Task 11 Step 4 note; (b) pg-mem `count()`/`returning` fidelity — Task 9 Step 6 note; (c) `lucide-react` version/export drift — Task 11 Step 1 + Task 16 Step 1 notes; (d) TS project-reference `composite` interaction after `noEmit` — Task 0 Step 5 note.
```
