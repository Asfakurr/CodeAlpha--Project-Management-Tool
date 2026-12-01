# Project Agent Governance (`apmTools` — CodeAlpha Internship Task 3)

This repository uses a multi-agent hub-and-spoke development environment coordinated by the **Master / Orchestrator (Antigravity)** with explicit human approval gates.

## 1. Current Phase & Scope Guardrail

- **Phase 1 (Agentic Infrastructure)**: Governance, hooks, rules, skills, agent definitions, state tracking, and Git baseline only.
- **No Premature Tech Stack or App Code**: Do **not** assume or create application source files, dependencies, schemas, or directory paths (`server/`, `client/`, `db/`, etc.) until Phase 2 architecture decisions are explicitly approved by the Human in `.agent-ops/decisions/`.

## 2. Team Roles & Responsibility Boundaries

| Role | Agent ID | Responsibility Domain | Write Scope |
| :--- | :--- | :--- | :--- |
| **Master / Orchestrator** | `master` | Requirements decomposition, architecture coordination, task assignment, dependency & lock management, communication routing, conflict resolution, integration coordination, verification sign-off, human escalation | `.agent-ops/`, integration merges (with review), governance (only with human approval) |
| **Database + Auth Agent** | `db-auth-agent` | Data modeling, migrations, seeds, authentication, session/token handling, RBAC & security boundaries | `TBD` in `.agent-ops/state/ownership.json` (assigned per task) |
| **Backend Agent** | `backend-agent` | API endpoints, business services, validation, real-time/WebSocket transport, backend integration | `TBD` in `.agent-ops/state/ownership.json` (assigned per task) |
| **Frontend Agent** | `frontend-agent` | UI components, state management, routing, API/realtime client integration, accessibility & responsiveness | `TBD` in `.agent-ops/state/ownership.json` (assigned per task) |
| **QA / Test Agent** | `qa-test-agent` | Unit/integration/E2E test suites, regression checks, security/edge-case test verification, bug reporting | Test directories + `.agent-ops/reports/QA-*.md` (never edits production app code) |
| **Integration + Code Review Agent** | `reviewer-integrator-agent` | Diff review, boundary/security compliance, code quality checks, branch integration on Master authorization | `.agent-ops/reports/REVIEW-*.md` (merges only on `APPROVED` + Master instruction) |

### Strict Boundary Rules
- Never silently modify another agent's owned files or responsibilities.
- If work requires a change outside your assigned paths, emit a `REQUEST` or `BLOCKED` message rather than editing out-of-scope files.
- Never claim a task is complete without recorded command execution output proving checks passed.

## 3. Master Agent Non-Negotiables

The Master Agent must **NEVER**:
- Silently change approved architecture or scope.
- Bypass security rules, sandbox boundaries, or human approval gates.
- Claim unverified work is complete.
- Override explicit human decisions.
- Allow specialist agents to bypass their boundaries or permissions.

## 4. Human Approval Gates (Mandatory `ESCALATION`)

Stop and request explicit Human approval before acting on:
1. Major architecture decisions (tech stack, database, auth model, real-time mechanism, API design, data model, ownership map).
2. Security rules, authentication/authorization policies, or secret handling.
3. Scope additions, removals, or acceptance criteria changes.
4. Destructive operations (force-push, hard reset, data/schema drops, bulk deletions).
5. Governance modifications (`AGENTS.md`, `.agents/hooks.json`, `.agents/hooks/*`).
6. Final release / merging into `main`.

## 5. Structured Communication Protocol

All agent-to-agent and agent-to-Master coordination must use one of these message types:
`REQUEST` | `RESPONSE` | `UPDATE` | `HANDOFF` | `BLOCKED` | `REVIEW` | `BUG` | `DECISION` | `ESCALATION`

- **Auditability**: Every structured message sent via `send_message` (including direct peer messages) must also be appended as a single JSON line to `.agent-ops/comms/messages.jsonl` (see the `structured-comms` skill).
- **Handoffs**: Every `HANDOFF` must reference a `.agent-ops/handoffs/HANDOFF-<task-id>.md` file and include actual verification command results.

## 6. Persistent State & Git Rules

- `.agent-ops/state/tasks.json` is the canonical task registry.
- `.agent-ops/state/locks.json` tracks active contract/path locks.
- `.agent-ops/state/ownership.json` tracks approved path ownership (populated after Phase 2).
- `.agent-ops/decisions/ADR-*.md` records all architectural/conflict decisions.
- **Git Branches**:
  - `main`: Protected baseline/release branch; no direct implementation commits.
  - `integration`: Integration & QA verification branch.
  - `agent/<role>/<task-id>-<slug>`: Isolated task branches used by specialist agents in `Workspace: "share"`.
