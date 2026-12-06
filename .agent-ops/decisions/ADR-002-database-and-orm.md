# ADR-002: Database Engine, ORM, and Migration Strategy

- **Status:** `APPROVED (2026-12-02)`
- **Date:** 2026-12-02
- **Phase:** Phase 2 — Application Architecture (Human Approved)
- **Human Approval Required:** **Yes — Approved by Human**

---

## Decision

- **Primary Database Engine:** **PostgreSQL 16** (local dev & integration testing via `docker-compose.yml`, managed PostgreSQL in production).
- **ORM & Migration Tooling:** **Drizzle ORM (`drizzle-orm` + `pg` + `drizzle-kit`)**.
- **Environment Fallback Option (Pending Human Decision):** If running Docker Desktop locally is undesired, **SQLite (`@libsql/client` or Node/Drizzle SQLite adapter)** can serve as a zero-Docker local dev option, at the cost of losing Postgres concurrency parity.

> **Observed Local Environment Fact (Updated 2026-12-02):** `docker` CLI (`/usr/local/bin/docker`) is installed, the Docker daemon IS running (`docker info` succeeded outside the read-only sandbox), and `postgres:16-alpine` is present locally. PostgreSQL 16 via Docker Compose is confirmed as the primary database; SQLite remains documented strictly as an emergency fallback only.

## Alternatives Considered

1. **PostgreSQL + Drizzle ORM (Recommended)**
   - Pure JS/TS `pg` driver avoids native C++ binary compatibility issues on **Node v26.13.1**.
   - Explicit SQL-aligned query builder gives clean control over transactions, row locking, and atomic card-position updates.
   - Generates inspectable SQL migrations via `drizzle-kit`.
2. **PostgreSQL + Prisma ORM**
   - *Tradeoff:* Great schema ergonomics, **but** Prisma relies on native/engine binaries that frequently lag behind bleeding-edge Node major versions (`v26.x`) and abstract away fine-grained transactional ordering queries.
3. **SQLite (Local File)**
   - *Tradeoff:* Zero-container startup, **but** single-writer file locking causes `SQLITE_BUSY` friction under concurrent API/WebSocket/E2E test runs, requires manual `PRAGMA foreign_keys = ON`, and diverges from production PostgreSQL enums/types (`TIMESTAMPTZ`, `JSONB`).
4. **MongoDB / NoSQL**
   - *Rejected:* Collaborative project management (Users, Memberships, Boards, Columns, Tasks, Assignments, Comments) is deeply relational with strict referential integrity and cascade requirements.

## Scope Classification

- **REQUIRED:** Relational schema with SQL migrations, foreign-key constraints, `ON DELETE CASCADE`/`RESTRICT` rules, indexes, transactional support, and deterministic seed script (`db-auth-agent`).
- **OPTIONAL:** `drizzle-kit studio` for local DB inspection.
- **OVERENGINEERING:** Multi-tenant DB sharding, Redis caching tier, soft-delete everywhere, event-sourcing tables.

## Reason

PostgreSQL provides production-grade integrity, native transactions for Kanban drag-and-drop position updates, and multi-user concurrency. Drizzle ORM eliminates native ABI risk on Node v26 while keeping schema/migrations owned cleanly by `db-auth-agent` in `apps/api/src/db/`.

## Tradeoffs

- **Pros:** Full dev/test/prod parity, native enums & `TIMESTAMPTZ`, clean SQL migrations, zero Node v26 native-addon breakage with `pg`.
- **Cons:** Requires Docker daemon running locally for Postgres dev/test containers.

## Consequences

- `db-auth-agent` owns `apps/api/src/db/` (schema, migrations, seed, transaction helpers) and `drizzle.config.ts` (within `apps/api/`).
- Dedicated `TEST_DATABASE_URL` (separate database or schema in Postgres) must be configured for isolated QA integration/E2E runs.
