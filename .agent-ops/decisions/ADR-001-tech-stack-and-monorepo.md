# ADR-001: Technology Stack, Monorepo Layout, and Dependency Strategy

- **Status:** `APPROVED (2026-12-02)`
- **Date:** 2026-12-02
- **Phase:** Phase 2 — Application Architecture (Human Approved)
- **Human Approval Required:** **Yes — Approved by Human**

---

## Decision

Adopt a **TypeScript-first `pnpm` workspace monorepo** with a **modular monolith backend** and **React SPA frontend**:

- **Workspace Layout:**
  - `apps/api/` — Express 5 + TypeScript modular monolith backend (+ Socket.IO in Bonus phase)
  - `apps/web/` — React 18/19 + TypeScript + Vite SPA frontend
  - `packages/contracts/` — Shared Zod schemas, TypeScript DTOs, API error codes, and WebSocket event types
  - `tests/` — Cross-cutting API, RBAC/IDOR security, WebSocket, and Playwright E2E suites (`qa-test-agent`)
- **Frontend Stack:**
  - **REQUIRED:** React + TypeScript + Vite, React Router, TanStack Query, React Hook Form + Zod (`@hookform/resolvers/zod`), Tailwind CSS + Radix UI primitives (shadcn/ui pattern), React Context (auth) + minimal Zustand (UI state).
  - **OPTIONAL (High-Value):** `@dnd-kit/core` + `@dnd-kit/sortable` (paired with accessible keyboard/dropdown card-move fallback), `sonner` toasts, `socket.io-client` (Bonus phase).
  - **OVERENGINEERING:** Next.js SSR/RSC, Redux Toolkit/MobX, GraphQL/Apollo, CRDTs/Yjs, micro-frontends.
- **Backend Stack:**
  - **REQUIRED:** Node.js (local verified `v26.13.1`, portable `engines.node: ">=22.12.0"` for Node 22 LTS parity) + TypeScript (`^5.9.3` for `typescript-eslint@8.74.0` peer compatibility), Express 5 (`^5.3.0`), Zod (`^4.6.7`), `helmet` (`^8.3.0`), `cors` (`^2.8.6`), `pino` (`^10.4.0`), Vitest (`^5.1.2`) + Supertest (`^7.3.2`).
  - **Runtime Compatibility Verification (2026-12-02):** Only Node `v26.13.1` + `pnpm 12.21.0` are installed locally (Node 22 LTS is not preinstalled). Verified `engines` across all chosen dependencies (`express`, `drizzle-orm`, `drizzle-kit`, `pg`, `vite`, `vitest`, `eslint`, `react-router-dom`, `@playwright/test`) — all declare compatibility with both Node 22 LTS (`>=22.12.0`) and Node 26 (`>=26.0.0`), and require zero native C++ N-API addons when using Node's built-in `crypto.scrypt` and pure-JS `pg`. `typescript` is pinned to `^5.9.3` because `typescript@7.0.2` violates `typescript-eslint@8.74.0` peerDependencies (`>=4.8.4 <6.1.0`).
  - **OPTIONAL:** `express-rate-limit` on auth/write endpoints, OpenAPI generation from Zod (`zod-to-openapi`).
  - **OVERENGINEERING:** Microservices, NestJS DI boilerplate, Kafka/RabbitMQ, Redis event bus, GraphQL.
- **Infrastructure & Dependency Bootstrapping:**
  - Centralized dependency installation once by Master (with Human approval) during Phase 3 Wave 0 scaffold, preventing concurrent lockfile conflicts across `Workspace: "share"` subagent worktrees.
  - Local dev via `pnpm` workspace scripts + `.env` (gitignored, documented via `.env.example`) + Docker Compose for PostgreSQL.
  - Production deployment target: containerized API (Node) + static SPA (`apps/web/dist` served via CDN/Vercel/Render/Nginx) + managed PostgreSQL.

## Alternatives Considered

1. **Flat top-level (`backend/` + `frontend/` + `shared/`) without workspaces**
   - *Rejected:* Sharing TypeScript/Zod DTOs across independent `package.json` trees requires fragile relative imports (`../../shared`) or manual tarball linking, breaking typechecking and IDE tooling.
2. **Next.js Full-Stack App Router (UI + API Route Handlers)**
   - *Rejected:* Poor fit for stateful WebSocket servers (Socket.IO), forces SSR/Client boundary boilerplate across an authenticated Kanban board, and blurs `frontend-agent` vs `backend-agent` ownership boundaries.
3. **Fastify or NestJS instead of Express 5**
   - *Rejected:* Express 5 provides native async error propagation with minimal boilerplate and seamless `http.Server` sharing with Socket.IO. NestJS adds unnecessary ceremony for internship scope.
4. **Python (FastAPI) backend + React frontend**
   - *Rejected:* Loses shared end-to-end Zod/TypeScript contract validation (`packages/contracts/`) between backend and frontend, increasing contract drift risk across parallel agents.

## Reason

- Single-language TypeScript (`packages/contracts/`) enforces compile-time and runtime contract parity between `backend-agent` and `frontend-agent`.
- Express 5 + React/Vite optimizes implementation speed, portfolio clarity, and clean file-tree isolation (`apps/api/src/modules/**` vs `apps/web/**` vs `tests/**`).
- `pnpm` is already installed locally (`/opt/homebrew/bin/pnpm`), alongside Node `v26.13.1`.

## Tradeoffs

- **Pros:** Strong type safety across layers, fast Vite HMR, zero SSR hydration bugs, deterministic path ownership for parallel agents.
- **Cons:** Root `package.json` and `pnpm-lock.yaml` are shared files; adding packages mid-sprint requires a `REQUEST` to Master + Human approval rather than ad-hoc installs by specialists.

## Consequences

- `packages/contracts/` becomes the single source of truth for request/response/WS shapes and must be locked via `.agent-ops/state/locks.json` during changes.
- Master must bootstrap root configs and dependencies in Wave 0 (after Human approves Phase 2).
