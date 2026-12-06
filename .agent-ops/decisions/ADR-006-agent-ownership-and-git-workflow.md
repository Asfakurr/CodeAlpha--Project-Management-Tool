# ADR-006: Agent Ownership Boundaries, Git Workflow, and Quality Gates

- **Status:** `APPROVED (2026-12-02)`
- **Date:** 2026-12-02
- **Phase:** Phase 2 — Application Architecture (Human Approved)
- **Human Approval Required:** **Yes — Approved by Human**

---

## Decision

### 1. Proposed `.agent-ops/state/ownership.json` Path Map
*(Not yet applied to `ownership.json` — awaits Human approval.)*

| Role | Assigned Write Paths | Explicitly Forbidden |
| :--- | :--- | :--- |
| `master` | `.agent-ops/**`, root workspace configs (`package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `tsconfig.base.json`, `.env.example`, `docker-compose.yml`), `packages/contracts/**` | Direct feature implementation |
| `db-auth-agent` | `apps/api/drizzle.config.ts`, `apps/api/src/db/**`, `apps/api/src/auth/**` | `apps/web/**`, `apps/api/src/modules/**`, root lockfiles |
| `backend-agent` | `apps/api/src/modules/**`, `apps/api/src/middleware/**`, `apps/api/src/realtime/**`, `apps/api/src/lib/**`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/package.json` (read-only after Wave 0 unless Master-approved) | `apps/api/src/db/**`, `apps/api/src/auth/**`, `apps/web/**` |
| `frontend-agent` | `apps/web/**` | `apps/api/**`, `packages/contracts/**` (unless locked/assigned), root lockfiles |
| `qa-test-agent` | `tests/**`, `.agent-ops/reports/QA-*.md` | Any production code in `apps/**` or `packages/**` |
| `reviewer-integrator-agent` | `.agent-ops/reports/REVIEW-*.md` (+ merges to `integration` only after `APPROVED` + Master instruction) | Any feature/test authoring in `apps/**`, `packages/**`, `tests/**` |

### 2. Git, Worktree Isolation & `.agent-ops/` Clean-Diff Rule
- **Branches:** `main` (protected release, Human-gated), `integration` (QA/review baseline), `agent/<role>/<task-id>-<slug>` (task branches in `Workspace: "share"` worktrees).
- **Critical Hygiene Rule:** Specialist branches must **NEVER** commit `.agent-ops/comms/messages.jsonl` or `.agent-ops/state/*.json`. Master alone commits `.agent-ops/state/` and `.agent-ops/comms/` updates on `integration`. Specialist branches only contain scoped code changes + `.agent-ops/handoffs/HANDOFF-<task-id>.md`. This prevents merge conflicts across parallel branches.
- **Contract Locking:** `packages/contracts/**` is frozen during implementation waves. Changes require `REQUEST` -> Master acquires lock in `.agent-ops/state/locks.json` -> contract update reviewed & merged to `integration` -> lock released -> active branches rebase/merge `integration`.

### 3. Wave Dependency DAG & Verification Loop
- **Wave 0 (`master` + Human Gate):** Bootstrap monorepo, `docker-compose.yml`, root `pnpm` dependencies, and `packages/contracts/` v1 on `integration`.
- **Wave 1 (`db-auth-agent`):** DB schema, migrations, seed, auth & RBAC middleware -> `HANDOFF` -> `REVIEW` -> merge (`--no-ff`) to `integration`.
- **Wave 2 (Parallel after Wave 1 lands on `integration`):**
  - `backend-agent`: Core REST modules (Projects, Members, Boards, Columns, Tasks, Assignments, Comments) + unit/API tests.
  - `frontend-agent`: Auth UI, App Shell, Projects, Board/Column/Card UI, Task Modal, Comments against `packages/contracts/`.
  - `qa-test-agent`: Test harness + Wave 1 Auth/RBAC/DB constraint tests on `integration`.
- **Wave 3 (Integration + Bonus):**
  - Core MVP E2E + IDOR security suite on `integration` -> Bug loop (`BUG` -> owner fix -> `REVIEW` -> merge -> `qa-test-agent` re-verify).
  - Bonus task: `backend-agent` (Notifications + Socket.IO) & `frontend-agent` (WS cache bridge + Notification UI) -> `REVIEW` -> `integration` -> `qa-test-agent` WS & E2E verification.
- **Release Gate:** Final `REVIEW` + `QA` pass on `integration` -> `ESCALATION` to Human for `integration -> main` merge.

## Alternatives Considered

1. **Specialists installing npm packages independently in their branches**
   - *Rejected:* Triggers `pre_tool_guard.py` `force_ask` repeatedly and guarantees `pnpm-lock.yaml` merge conflicts.
2. **Allowing specialists to commit `.agent-ops/comms/messages.jsonl` inside feature branches**
   - *Rejected:* Guaranteed append-line merge conflicts on every `--no-ff` merge to `integration`.

## Reason

Maximizes parallel velocity in `Workspace: "share"` worktrees while preserving strict accountability, auditable comms, contract safety, and clean `git diff integration...<branch>` reviews.

## Tradeoffs

- **Pros:** Zero lockfile/state merge conflicts, deterministic path-ownership enforcement, clear bug-routing loop.
- **Cons:** Any mid-project package addition or `packages/contracts/` change requires a brief Master-mediated lock/sync step.

## Consequences

- Master will update `.agent-ops/state/ownership.json` only after Human approves Phase 2.
- All Wave 0–3 tasks will be registered in `.agent-ops/state/tasks.json` only after Human approves Phase 2.
