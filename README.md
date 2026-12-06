# apmTools — Collaborative Project Management Tool

CodeAlpha Internship Task 3. A full-stack project management app with projects, boards,
Kanban columns, tasks, assignments, comments, in-app notifications, and real-time updates.

> **Governance:** this repository is developed by a multi-agent team coordinated by
> `AGENTS.md` and `.agent-ops/`. See `AGENTS.md` for role boundaries and approval gates.

## Stack

- **Monorepo:** pnpm workspaces
- **Backend:** Node.js 22+, Express 5, TypeScript, Drizzle ORM, PostgreSQL 16, Socket.IO
- **Frontend:** React 19, Vite, React Router, TanStack Query, Tailwind CSS
- **Contracts:** Zod schemas shared by API and web (`@apm/contracts`)
- **Testing:** Vitest (unit/integration) + Playwright (E2E)

## Layout

```
apps/api        Express API + Socket.IO realtime gateway
apps/web        React SPA
packages/contracts  Shared Zod schemas and types
tests           Cross-app integration, realtime, security, and E2E suites
.agent-ops      Task registry, locks, ADRs, handoffs, reports, comms
```

## Prerequisites

- Node.js `>= 22.12`
- pnpm `12.x`
- Docker (for PostgreSQL 16 on host port `5433`)

## Setup

```bash
pnpm install --frozen-lockfile
cp .env.example .env          # fill in 32+ char JWT secrets
pnpm db:up                    # start PostgreSQL
pnpm --filter @apm/api db:migrate
pnpm --filter @apm/api exec tsx src/db/seed.ts   # optional demo data
```

Create the test database if needed, then migrate it:

```bash
docker compose exec postgres createdb -U apm apm_test   # first time only
DATABASE_URL=postgresql://apm:apm_dev_password@localhost:5433/apm_test \
  pnpm --filter @apm/api db:migrate
```

### Demo accounts (after seeding)

| Email             | Password       | Role                 |
| :---------------- | :------------- | :------------------- |
| `alice@apm.local` | `Password123!` | Project Alpha owner  |
| `bob@apm.local`   | `Password123!` | Project Alpha member |
| `carol@apm.local` | `Password123!` | Outsider (Beta only) |

## Run

```bash
pnpm dev:api    # http://localhost:4001
pnpm dev:web    # http://localhost:5173 (proxies /api and /socket.io)
```

## Verify

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```

`pnpm test` runs contracts, API, web, and cross-app Vitest suites.

### E2E

Playwright currently requires the servers to be running manually (there is no
`webServer` block yet):

```bash
pnpm dev:api   # terminal 1
pnpm dev:web   # terminal 2
pnpm --filter @apm/tests test:e2e
```

E2E expects PostgreSQL on `:5433` with `apm_test` migrated.

## Realtime model

Writes go through validated, RBAC-checked REST endpoints. After a transaction
commits, the service emits a domain event that the Socket.IO gateway broadcasts to
authorized rooms:

- `user:<userId>` — `notification:new`
- `board:<boardId>` — `task:created|updated|moved|deleted`, `comment:created|deleted`

Socket handshakes require a valid `apm_access` cookie **and** an allowlisted `Origin`.

## Release status

Wave 3 (realtime + notifications) is complete and verified on `integration`.
Merging `integration → main` and tagging `v1.0.0` are gated on explicit Human
approval (see `.agent-ops/handoffs/HANDOFF-T-020.md`).
