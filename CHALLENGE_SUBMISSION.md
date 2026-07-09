# Submission

## Development Process

A chronological log of how the solution was built, and where AI was used.

**1. Initialization.** Started Claude Code and ran `/init` to bootstrap the
project context.

**2. Exploration.** Studied the codebase, did the basic setup, and ran the
app both locally and in Docker to confirm the starting point. Read the
challenge spec to understand requirements and constraints.

**3. Brainstorming (spec + plan).** Used the
[superpowers](https://github.com/obra/superpowers) plugin and ran
`/brainstorm` to produce a design spec and an implementation plan.

- **3.1 — Scope.** Given the time box, chose a balanced, production-leaning
  approach and spread the effort across all six requirement areas: frontend,
  server communication, persistence, security, code quality, and testing.
- **3.2 — Postgres over SQLite.** Picked Postgres to avoid `SQLITE_BUSY`
  contention. SQLite is simpler for this narrow task, but for a real project
  with a scaling roadmap, choosing Postgres from day one is the stronger call.
- **3.3 — Domain-oriented layout.** Everything framework-agnostic lives in
  the engine: entities, the repository interface, the Drizzle adapter, the
  service, the DB schema, and migrations. The web app is a thin layer —
  `action`/`loader` call the service and map results to HTTP/UI. This is
  classic ports & adapters / DDD: an explicit repository, logic testable
  without React or HTTP, clean architecture, and a small, easy-to-read web
  layer.
- **3.4 — UI kit.** Extracted the UI into a dedicated UI kit built on
  shadcn / Tailwind 4 — a top-tier, well-supported choice with a large
  community, accessibility out of the box, and easy integration.

**4. Error handling, validation, security.**

- **4.1** — zod for input validation (the standard).
- **4.2** — SSRF protection blocking local/private addresses.
- **4.3** — rate limiting.
- **4.4** — basic typed-error handling.
- **4.5** — validation at the engine level, plus client-side pre-validation.

**5. Testing & Docker.**

- **5.1** — test coverage across web and engine.
- **5.2** — added a Postgres service + volume + healthcheck to
  `docker-compose`.
- **5.3** — migrations generated with drizzle-kit and applied on startup
  (`migrate.ts` runs before the server boots), so the DB is ready inside the
  container.
- **5.4** — Vitest for engine units, the service, the pg-mem repository, and
  route integration.

**6. Spec + plan produced.**

- `docs/superpowers/specs/2026-07-09-url-shortener-design.md`
- `docs/superpowers/plans/2026-07-09-url-shortener.md`

**7. Implementation.** Executed the plan subagent-driven — a team of agents
running on Claude Opus — where a fresh implementer subagent ran each task
with an independent spec-and-quality code review afterward, followed by
adversarial fixes. That review process caught two real production bugs: a
broken unique-violation error mapping for `drizzle-orm@0.44`, and a
migrations-path bug that only surfaced in the bundled Docker build.

**8. Docker lifecycle scripts.** Added `package.json` commands to manage the
Docker environment (up/start/stop/restart/rebuild/down/logs).

**9. Tooling.** Added and configured ESLint, Prettier, and Husky +
lint-staged.

**10. Manual verification.** Ran the app by hand.

- **10.1** — a few small Layout fixes.
- **10.2** — client-side URL validation before submit.
- **10.3** — added Storybook for the UI kit.
- **10.4** — exercised the app and confirmed correct behavior.

**11. Additional review pass.** Ran a review team of agents — 2 frontend
engineers, 1 software architect, 1 DB architect, 2 QA engineers, 2 security
engineers, and 1 DevOps engineer.

- **11.1** — surfaced a few non-critical issues worth fixing right away.
- **11.2** — added a duplicate-URL check so re-submitting an already-shortened
  URL returns the existing short code.
- **11.3** — reorganized `applications/web/app/components/*` into a
  feature-based structure.

**Example prompt style:** per-task briefs extracted from the plan, each with
exact code and TDD RED/GREEN steps, e.g. "Task 3: URL validator — write a
failing test for SSRF host blocking (private IPs, IPv4-mapped IPv6,
trailing-dot hosts), then implement `validateUrl` with zod to make it pass."

## Feedback

Brief and honest: the challenge was clear. The intentional flaws combined
with the planted dependency/version issues (e.g. the drizzle error-shape
change, the bundled migrations-path bug) made this feel like a realistic
refactor rather than a synthetic exercise.
