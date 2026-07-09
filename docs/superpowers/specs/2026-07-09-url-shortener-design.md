# URL Shortener — Refactor Design

**Date:** 2026-07-09
**Challenge:** CareerOS full-stack take-home (`CHALLENGE_DESCRIPTION.md`)
**Goal:** Refactor the deliberately-flawed URL shortener into a clean, tested, Docker-runnable app covering all six requirement areas (frontend, server communication, persistence, security, code quality, testing).

## Strategy

Broad + solid: hit every requirement area at solid quality rather than deep-diving a subset. Evaluators grade against a checklist; competent coverage of all areas scores best. Guard against over-engineering — small, focused units, no speculative abstraction (no CQRS, event bus, generic base classes).

## Decisions (locked)

| Area | Decision |
|------|----------|
| Architecture | **Variant A** — engine = full domain core; web = thin adapter |
| Database | **Postgres + Drizzle**, local `docker-compose` service (not managed/Supabase) |
| Click stats | `COUNT(clicks)` aggregate, **no** denormalized counter |
| Security | Rate limiting + URL validation/SSRF guard + max length + dedup |
| Testing | **Vitest**, full: engine units + service + Drizzle repo (pg-mem) + route integration |
| UI | **shadcn new-york** primitives copied into web; conventions from `trendstone/packages/ui-kit` |
| Theme | **Dark only** (slate CSS vars, no light, no toggle) |
| List view | **Separate `/urls` route** (home = form; `/urls` = stats table) |
| engine tsconfig | **typecheck-only** — remove `dist` emit |

## Architecture — Variant A (ports & adapters)

Dependency direction: `services → ports ← db/adapter`. Domain never imports Drizzle, React, or HTTP. Service depends on the `UrlRepository` interface; the Drizzle adapter is injected at the web composition root (DIP).

- **`libs/engine`** = framework-agnostic domain library (not a server). Entities, ports, service, code generator, validator, rate-limiter, Drizzle adapter, schema, config. Nothing listens or routes.
- **`applications/web`** = the HTTP server (React Router v7 SSR). Route `loader`/`action` call the engine service and map results to HTTP/UI. Imports domain **only** from `@url-shortener/engine`.
- **Composition root**: `applications/web/app/lib/services.server.ts` builds the pg pool + Drizzle repo, injects into the service, holds a singleton reused across requests. `.server.ts` suffix guarantees it never reaches the client bundle (holds `DATABASE_URL`).

Request flow:
```
browser → applications/web (SSR: loader/action)
            → services.server.ts (composition root)
               → engine: UrlShortenerService
                  → UrlRepository (port) ← DrizzleUrlRepository (adapter) → Postgres
```

## Target directory hierarchy (standard-conformant)

```
libs/engine/src/
  domain/
    shortened-url.ts        # entity/type: id, code, url, createdAt, clickCount
    click.ts                # entity/type: id, urlId, clickedAt, referrer?, userAgent?
    errors.ts               # InvalidUrlError, CodeNotFoundError, RateLimitError, CodeCollisionError
  ports/
    url-repository.ts       # interface: save, findByCode, findByUrl, listWithStats, recordClick
    rate-limiter.ts         # interface: check(key) -> allowed | throws RateLimitError
  services/
    url-shortener.ts        # UrlShortenerService: shorten(), resolve(), list()
  code/
    code-generator.ts       # nanoid-based; configurable alphabet + length; collision-retry
  validation/
    url-validator.ts        # zod schema: http(s) only, max length, SSRF host block
  ratelimit/
    in-memory-rate-limiter.ts  # token-bucket impl of RateLimiter port
  db/
    schema.ts               # Drizzle pg schema (urls, clicks)
    client.ts               # pg pool + drizzle instance from env
    drizzle-url-repository.ts  # adapter implementing UrlRepository
    migrate.ts              # apply migrations on boot
  config.ts                 # env parse (DATABASE_URL, PUBLIC_URL, limits) via zod
  index.ts                  # public surface (barrel)
  # __tests__ or *.test.ts colocated per unit

libs/engine/
  drizzle.config.ts         # drizzle-kit config (schema path, migrations out dir)
  drizzle/                  # generated SQL migrations
  vitest.config.ts

applications/web/app/
  root.tsx                  # HTML shell + restyled ErrorBoundary (dark, clean 404)
  routes.ts                 # route table
  routes/
    _index.tsx              # action = shorten; loader = baseUrl; result card + copy + toast
    urls._index.tsx         # loader = listWithStats; stats table + empty state
    s.$code.tsx             # loader = resolve + recordClick → redirect | 404
  components/
    ui/                     # copied shadcn primitives (button, input, card, table, badge, field, sonner, skeleton)
    site-header.tsx         # logo + nav (home ⇄ /urls)
  lib/
    utils.ts                # cn = twMerge(clsx())
    services.server.ts      # composition root (singleton service + repo)
  app.css                   # slate dark CSS variables + Tailwind
  vitest.config.ts
```

**engine tsconfig change:** drop `outDir`/`declaration`/`declarationMap`/`sourceMap`/`composite` emit; engine `build`/`typecheck` becomes `tsc --noEmit`. Web consumes raw `src` via Vite `ssr.noExternal` (already configured). Remove now-dead `dist/`. Resolve any TS project-reference (`composite`) interplay in the root `tsconfig.json` during implementation (references exist only for typecheck, since web transpiles source directly).

## Data model

**Drizzle / Postgres schema:**

```
urls
  id          uuid pk                       # generated in app layer (crypto.randomUUID)
  code        text unique not null          # short code (indexed via unique)
  url         text not null                 # original, validated
  created_at  timestamptz not null default now()

clicks
  id          uuid pk                       # generated in app layer
  url_id      uuid not null → urls.id (fk, on delete cascade), indexed
  clicked_at  timestamptz not null default now()
  referrer    text null
  user_agent  text null
```

**UUID generation:** ids are generated in the application layer (`crypto.randomUUID()`), not via a DB `gen_random_uuid()` default. This keeps the Drizzle repo portable and makes **pg-mem** tests reliable (pg-mem doesn't guarantee `gen_random_uuid()`).

Click count = `COUNT(clicks)` per url via aggregate join in `listWithStats`. Rationale: accurate, no double-write race, enables time-based stats later. Read volume is trivial for this tool; a cached counter is YAGNI now.

## Flows

**Shorten (`_index` action):**
1. Parse form → `url-validator` (zod: http/https scheme, ≤2048 chars, block private/loopback/link-local hosts + non-http schemes).
2. `rate-limiter.check(clientIp)` → throws `RateLimitError` if exceeded.
3. Dedup: `findByUrl` — if exists, return existing code (idempotent, no table bloat).
4. Else `code-generator` → generate; `save` with collision-retry on unique violation (regenerate, max N tries → `CodeCollisionError`).
5. Return `{ code, shortUrl }` → UI shows result card + success toast.

**Resolve (`s.$code` loader):**
1. `findByCode`. Not found → throw 404 `Response`.
2. `recordClick(urlId, { referrer, userAgent })` — insert click row; a logging failure must **not** block the redirect.
3. `redirect(originalUrl)`.

**List (`/urls` loader):** `listWithStats()` → `[{ code, url, clickCount, createdAt }]` ordered by `createdAt` desc.

## Error handling, validation, security

- **Validation (zod, engine):** `url` required, ≤2048 chars, parseable `URL`, scheme ∈ {http, https}. SSRF guard rejects `localhost`, `127.x`, `::1`, private ranges (`10.x`, `172.16–31.x`, `192.168.x`), link-local `169.254.x`, `.internal`. Non-http schemes (`javascript:`, `data:`, `file:`) rejected by scheme check.
- **Rate limiting:** in-memory token bucket keyed by IP (from `X-Forwarded-For`/remote addr), e.g. 10 req/min. `RateLimiter` interface → swappable for Redis later. Exceeded → `RateLimitError` → 429-style UI message.
- **Typed domain errors → HTTP/UI mapping:** engine throws typed errors, never raw strings. Web `action` catches → returns `{ error: { field?, message } }` (RRv7 action data); form renders inline message; no thrown 500s for expected failures. Unknown code → 404 `Response` → root `ErrorBoundary` (restyled).
- **Loading states:** RRv7 `useNavigation()` → submit button spinner + disabled during action; sonner toast on success/error.
- **Server-only:** DB client, repo, service, rate-limiter live behind `*.server.ts` composition root — never bundled to client. Validation schema shared via engine (client may pre-validate) but the server always re-validates.

## UI

shadcn **new-york** style, conventions mirrored from `trendstone/packages/ui-kit` (`cn`, cva variants, lucide-react). Copy only needed primitives into `web/app/components/ui`: `button`, `input`, `card`, `table`, `badge`, `field`/`label`, `sonner`, `skeleton`. Dark-only slate CSS variables in `app.css` (no light block, no toggle).

- `_index.tsx` — hero + form (input + submit with spinner); result card with copy button + toast; link to `/urls`.
- `urls._index.tsx` — table: short code (link), original url (truncate), clicks (badge), created; empty state; link back.
- `site-header.tsx` — logo + nav. Root `ErrorBoundary` restyled (clean dark 404).

New web deps: `clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react`, `@radix-ui/react-slot`, `@radix-ui/react-label`, `sonner`, plus `vitest`, `@testing-library/react`, `happy-dom`.

## Testing (Vitest, full)

- **Engine unit:** `code-generator` (uniqueness, length, collision-retry), `url-validator` (valid/invalid schemes, SSRF hosts, length limit), `in-memory-rate-limiter` (allow/block across window), `url-shortener` service against an in-memory fake `UrlRepository` (dedup, retry, error paths).
- **Repository integration:** `drizzle-url-repository` against **pg-mem** (in-memory Postgres emulation, no Docker in tests) — `save`/`findByCode`/`findByUrl`/`recordClick`/`listWithStats`. Note in comments that pg-mem doesn't cover every PG feature; schema/queries here are simple enough.
- **Route integration:** `_index` action (success, invalid url, rate-limited), `s.$code` loader (redirect + click recorded, 404).
- **Wiring:** `vitest.config.ts` per package; add `test` task to `turbo.json` + `test` scripts in package.json.

New engine deps: `drizzle-orm`, `pg`, `nanoid`, `zod`; dev: `drizzle-kit`, `vitest`, `pg-mem`, `@types/pg`.

## Docker & persistence

- `docker-compose.yml`: add `db` service (`postgres:16-alpine`) with named volume + healthcheck; `web` gets `depends_on: db: condition: service_healthy` and `DATABASE_URL` env. Web published on host port **3300** → container 3000 (per current compose). **Fix existing inconsistency:** `PUBLIC_URL` must match the host port, i.e. `http://localhost:3300` (current compose still says `:3000`, which would make generated short links point at the wrong port).
- Migrations: generated by `drizzle-kit`; applied on boot via `migrate.ts` before the server starts (DB ready inside the container). Dockerfile `production` stage must include the `drizzle/` migrations + engine `src`.
- `.env.example`, `README.md` Docker section, and `CHALLENGE_SUBMISSION.md` updated with new env (`DATABASE_URL`), steps, and port `3300`.
- **Verify:** `docker-compose up --build` → shorten a URL → follow redirect → `docker-compose restart` (or down/up without volume removal) → data survives.

## CHALLENGE_SUBMISSION.md

Fill in during/after implementation: what was built and prioritized, what more would be done with time, AI usage (tools + example prompts), and feedback.

## Out of scope (YAGNI)

Custom/vanity codes, user accounts/auth, link expiry, QR codes, analytics beyond click count, Redis, light theme, managed/cloud DB.
