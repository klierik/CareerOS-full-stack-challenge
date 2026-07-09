# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Context: this is a coding-challenge starter

This repo is CareerOS's full-stack take-home test-task. **Read `CHALLENGE_DESCRIPTION.md` first** — it holds the full task spec, requirements, and evaluation guidelines. The committed code is a **deliberately flawed** URL shortener meant to be refactored, not preserved. Known intentional problems to fix, not imitate:

- `generateShortCode()` uses `chars = "abc"`, `length = 2` → only 9 possible codes, collision-prone.
- Storage is a module-level `Map` (`shortenedUrls`) → data lost on restart. Challenge requires a real DB (Drizzle encouraged) behind a repository abstraction.
- No input validation, no URL validation, no error handling beyond "URL is required".
- No click statistics (a required feature).
- `_index.tsx` intentionally garish Tailwind styling → replace with clean, consistent UI.

**Not every flaw is intentional.** Some bugs are plain human mistakes — wrong/mismatched package versions, misconfigured tooling, broken config — not part of the designed challenge. If something fails to install/build/run, suspect dependency versions and config before assuming it's a puzzle. Fix these directly.

Record work and AI usage in `CHALLENGE_SUBMISSION.md`. Solution must run via Docker (`docker-compose up --build`) — keep the README Docker section accurate and verify before considering done.

## Commands

```bash
pnpm install            # install (pnpm 10.20, enforced via packageManager)
cp .env.example .env    # required: sets PUBLIC_URL
pnpm dev                # turbo dev — web on http://localhost:5173
pnpm build              # turbo build (engine tsc → web react-router build)
pnpm typecheck          # turbo typecheck across all packages
pnpm clean              # remove build artifacts + .turbo
```

Per-package (run from package dir or with `pnpm --filter`):

```bash
pnpm --filter web dev            # only the web app
pnpm --filter web typecheck      # runs react-router typegen then tsc
pnpm --filter @url-shortener/engine typecheck
```

Docker (production build, serves on :3000):

```bash
docker-compose up --build
```

No test runner is configured yet. The challenge requires tests — add one (e.g. Vitest) and wire a `test` task into `turbo.json` and package scripts when you do.

## Architecture

pnpm workspace + Turbo monorepo, TypeScript project references (`tsconfig.json` references both packages).

- **`applications/web`** — React Router v7 in **SSR mode** (`react-router.config.ts` `ssr: true`). This is a full-stack framework: route modules export `loader` (read), `action` (mutation), and a default component. Routes are declared in `app/routes.ts`, not by file convention:
  - `routes/_index.tsx` — home; `action` creates a short code, `loader` supplies the base URL.
  - `routes/s.$code.tsx` — `loader` looks up `:code` and `redirect`s, or throws a 404 `Response`.
  - `app/root.tsx` — HTML shell + `ErrorBoundary`.
  - Route types come from generated `./+types/*` — run `react-router typegen` (via `pnpm --filter web typecheck`) if type imports break.

- **`libs/engine`** (`@url-shortener/engine`) — domain/business logic, framework-agnostic. Consumed by the web app as a workspace dependency. Its `main`/`types`/`exports` all point at **`src/index.ts` (raw TypeScript, not compiled `dist`)**. The web app's `vite.config.ts` therefore sets `ssr.noExternal` + `optimizeDeps.include` for it so Vite transpiles the source directly. Keep the public surface exported through `src/index.ts`.

### Cross-cutting notes

- **Env vars**: `vite.config.ts` sets `envDir: "../.."`, so `.env` is read from the repo root, not `applications/web`. `PUBLIC_URL` is the only app config (base for generated short links), read in `libs/engine/src/base-url.ts` via `process.env`. Dev = `localhost:5173`, Docker prod = `localhost:3000`.
- **Import boundary**: the web app imports domain logic only from `@url-shortener/engine`, never by deep path. New domain concepts (repository, code generator, stats) belong in the engine and should be exported from `src/index.ts`.
