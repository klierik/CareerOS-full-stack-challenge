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

## Testing

```bash
pnpm test        # all packages (engine unit + repo integration + web routes)
```
