# Submission

## What I Did

Refactored a deliberately-flawed in-memory URL shortener into a clean
ports-&-adapters application.

**Engine (`@url-shortener/engine`)** — framework-agnostic domain core:

- Domain entities and typed errors (`InvalidUrlError`, `CodeNotFoundError`,
  `RateLimitError`, `CodeCollisionError`) that the web layer maps to real HTTP responses.
- `UrlRepository` port with a Drizzle/Postgres adapter (`DrizzleUrlRepository`)
  plus an in-memory fake for fast unit tests.
- `UrlShortenerService` orchestrating shorten / resolve / list, including
  dedup (return the existing short code for a URL that was already
  shortened) and click recording.
- A nanoid-based code generator (62^7 keyspace with collision retry),
  replacing the original `chars = "abc"`, `length = 2` generator that only
  had 9 possible codes.
- A zod-based URL validator: http/https allowlist, SSRF host blocking
  (private/loopback ranges, including IPv4-mapped IPv6 and trailing-dot
  hardening), and a max URL length.
- An in-memory token-bucket rate limiter to protect the shorten endpoint.
- A zod config loader for environment variables (`PUBLIC_URL`,
  `DATABASE_URL`).

**Web (`applications/web`, React Router v7, SSR)** — thin adapter layer:

- A composition root (`services.server.ts`) wiring the engine's service to
  the Postgres repository.
- Home route: shorten `action` with a dark shadcn form, toast feedback, and
  loading state.
- `/s/:code` redirect route: records a click and resolves the destination,
  or throws a clean 404.
- `/urls` route: a stats table showing every shortened URL and its click
  count.
- A dark app shell, header/nav, and a restyled error boundary (replacing the
  original garish Tailwind styling).

**Persistence** — Postgres via Drizzle ORM, with migrations that run
automatically on first boot (both in dev and inside the Docker image), so
data survives restarts (the original module-level `Map` did not).

**Security** — rate limiting on the shorten action, strict URL/SSRF
validation, max-length enforcement, and dedup of previously-shortened URLs.
Rate limiting defaults to a global request ceiling (`RATE_LIMIT_GLOBAL_CAPACITY`)
that applies regardless of proxy setup, because `x-forwarded-for`/`x-real-ip`
are client-spoofable and the shipped Docker deployment has no fronting proxy
to sanitize them. Per-client (per-IP) limiting is opt-in via `TRUST_PROXY=true`
and should only be enabled behind a trusted reverse proxy that sets those
headers itself.

**Testing** — Vitest across the engine (unit tests for the code generator,
validator, rate limiter, service), the Drizzle repository (against pg-mem),
and the web route loaders/actions, wired into `turbo test` / `pnpm test`.

**Docker** — `docker-compose up --build` runs Postgres (named volume) and
the built web app together, exposed on `http://localhost:3300`.

I prioritized all six challenge requirement areas — frontend, server
communication, persistence, security, code quality, and testing — at a
solid, consistent level rather than over-investing in one area, and kept
the architecture clean (SOLID/DDD, repository pattern, dependency
inversion) so each concern is independently testable and swappable.

## What I Would Do With More Time

- Denormalized/cached click counters instead of a `COUNT` aggregate on read.
- Per-link time-series analytics (clicks over time, referrers).
- Custom/vanity short codes.
- User accounts and per-user link ownership.
- Link expiry.
- End-to-end tests with Playwright.
- Harden the dedup check against a TOCTOU race with a DB-level unique
  constraint on the source URL.
- Move SSRF protection from a denylist to an allowlist-based approach.
- Redis-backed distributed rate limiting (the current in-memory token
  bucket doesn't share state across multiple app instances) and a more
  robust proxy-aware IP strategy (e.g. a configurable trusted-hop count for
  parsing `X-Forwarded-For` chains behind multiple proxies/load balancers).

## AI Usage

Built with Claude Code using a structured skills workflow: brainstorming
(design decisions via Q&A) → a written spec (`docs/superpowers/specs/`) → a
detailed implementation plan (`docs/superpowers/plans/`) → subagent-driven
execution, where a fresh implementer subagent ran each task with an
independent spec-and-quality code review afterward, followed by adversarial
fixes. That review process caught two real production bugs: a broken
unique-violation error mapping for `drizzle-orm@0.44`, and a
migrations-path bug that only surfaced in the bundled Docker build.

Example prompt style: per-task briefs extracted from the plan, each with
exact code and TDD RED/GREEN steps, e.g. "Task 3: URL validator — write a
failing test for SSRF host blocking (private IPs, IPv4-mapped IPv6,
trailing-dot hosts), then implement `validateUrl` with zod to make it pass."

## Feedback

Brief and honest: the challenge was clear. The intentional flaws combined
with the planted dependency/version issues (e.g. the drizzle error-shape
change, the bundled migrations-path bug) made this feel like a realistic
refactor rather than a synthetic exercise.
