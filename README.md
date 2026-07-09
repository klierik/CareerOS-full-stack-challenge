# URL Shortener

## Tech Stack

```
url-shortener/
├── applications/web/    # React + React Router v7
└── libs/engine/         # Domain logic
```

| Technology                                    | Description                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [pnpm](https://pnpm.io/)                      | Fast, disk-efficient package manager with built-in monorepo support via workspaces                |
| [Turbo](https://turbo.build/)                 | High-performance build system for monorepos. Runs tasks in parallel and caches results            |
| [React](https://react.dev/)                   | Library for building user interfaces with components                                              |
| [React Router v7](https://reactrouter.com/)   | Full-stack React framework. Handles routing, data loading (loaders), mutations (actions), and SSR |
| [TypeScript](https://www.typescriptlang.org/) | Typed superset of JavaScript for catching errors at compile time                                  |
| [Tailwind CSS](https://tailwindcss.com/)      | Utility-first CSS framework for rapid UI development                                              |
| [Vite](https://vite.dev/)                     | Fast build tool and dev server with hot module replacement                                        |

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

Convenience scripts (wrap `docker-compose`):

```bash
pnpm docker:up        # build + start (detached)
pnpm docker:start     # start existing containers (no rebuild)
pnpm docker:stop      # stop containers (keep them + the data volume)
pnpm docker:restart   # restart containers
pnpm docker:rebuild   # rebuild image + recreate containers
pnpm docker:down      # stop and remove containers (data volume persists)
pnpm docker:logs      # follow logs
```

## Testing

```bash
pnpm test        # all packages (engine unit + repo integration + web routes)
```

## Security note: rate limiting

By default (no fronting proxy, e.g. the shipped `docker-compose up`), the
shorten endpoint is protected by a **global request ceiling**
(`RATE_LIMIT_GLOBAL_CAPACITY`, default 60/window) shared by all clients. This
is deliberate: `x-forwarded-for` / `x-real-ip` are client-controlled headers,
so trusting them without a real proxy in front would let an attacker spoof a
fresh IP per request and bypass per-client limiting entirely.

Per-client (per-IP) rate limiting is only enabled when `TRUST_PROXY=true`,
and should only be set when the app is deployed behind a trusted reverse
proxy that sets (and overwrites) those headers.
