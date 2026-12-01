# ADR-003: Authentication, Password Hashing, and Project-Scoped RBAC

- **Status:** `APPROVED (2026-12-02)`
- **Date:** 2026-12-02
- **Phase:** Phase 2 — Application Architecture (Human Approved)
- **Human Approval Required:** **Yes — Approved by Human**

---

## Decision

1. **Authentication Mechanism:** **`HttpOnly` Cookie Access JWT (15m) + DB-backed Rotating Refresh Token Cookie (7d)**.
   - Cookies configured with `HttpOnly: true`, `SameSite: "lax"`, `Secure: true` in production (`false` only in local HTTP dev/E2E), `Path: "/"`.
   - Refresh tokens stored in `refresh_tokens` table as **SHA-256 hashes** (never plaintext), supporting immediate revocation on logout and reuse detection.
   - Same-origin/CORS allowlist (`credentials: true`, never `*`) + custom header or double-submit CSRF protection for state-changing requests (`POST/PATCH/PUT/DELETE`).
   - WebSocket (`Socket.IO`) handshake authenticates automatically from the `HttpOnly` cookie and enforces strict `Origin` validation.
2. **Password Hashing:** **Node.js built-in `crypto.scrypt`** (per-user random 16-byte salt, memory-hard parameters, timing-safe `crypto.timingSafeEqual`) OR **`argon2` (`Argon2id`)** if native addon builds cleanly on Node v26.13.1.
   - *Recommendation:* Prefer `crypto.scrypt` (zero native dependencies on Node v26, OWASP-acceptable memory-hard KDF) or verify `argon2` during Wave 0; never use fast hashes or plain `bcrypt` without length bounds.
3. **RBAC & Permission Model:** **Strictly Project-Scoped RBAC (`OWNER` vs `MEMBER`) — NO global `ADMIN` role**.
   - **`OWNER`:** Project creator (plus promoted owners). Can update/delete project, add/remove members, promote/demote roles (guardrail: cannot remove/demote the last `OWNER`), manage columns/lists, and full CRUD on tasks/assignments/comments.
   - **`MEMBER`:** Can read project/boards/columns/tasks/comments, create/edit/move tasks, assign tasks to project members, add/edit/delete **own** comments.
   - *Human Decision (2026-12-02):* Confirmed — only `OWNER` or `task.created_by === user.id` may delete a task; a normal `MEMBER` cannot delete another member's task. Enforced server-side.
  - *Human Decision (2026-12-02):* Confirmed — `OWNER` can create/rename/reorder/delete `BoardColumn`s; `MEMBER` can view columns and move/operate on tasks, but cannot modify board structure. Enforced server-side.
   - **Global `ADMIN`:** Explicitly classified as **OVERENGINEERING** and omitted to eliminate cross-project privilege escalation surface.

## Alternatives Considered

1. **Stateless Bearer JWT in `Authorization` header (`localStorage` on frontend)**
   - *Rejected:* `localStorage` exposes tokens to any XSS payload, and short/long-lived stateless JWTs cannot be revoked immediately on logout or compromise.
2. **Stateful Opaque Session Cookie (DB/Redis lookup on every request)**
   - *Viable Alternative:* Simpler revocation without JWT signing keys, slightly higher DB read rate per API call. `HttpOnly` Access JWT + DB Refresh Token gives fast stateless verification on reads while preserving revocable sessions.
3. **Adding a global `ADMIN` or `VIEWER` role**
   - *Rejected for MVP:* Outside CodeAlpha Task 3 requirements; adds unused UI/API complexity.

## Reason

`HttpOnly` cookies protect tokens against XSS exfiltration, DB-hashed refresh tokens enable clean logout and session invalidation, and project-scoped `OWNER`/`MEMBER` RBAC aligns directly with collaborative group boards while minimizing IDOR and escalation vectors.

## Tradeoffs

- **Pros:** Strong XSS token protection, immediate logout revocation, seamless Socket.IO cookie handshake, zero global privilege escalation.
- **Cons:** Requires strict CORS `origin` configuration and `SameSite=Lax` + CSRF guard for cross-port local dev (`localhost:5173` -> `localhost:4000`, mitigated via Vite dev proxy or explicit origin allowlist).

## Consequences

- `db-auth-agent` owns `apps/api/src/auth/**` and exports `authenticate` middleware, `requireProjectMember`, `requireProjectRole`, and `verifySocketAuth`.
- Every project/board/column/task/comment endpoint **must** resolve the parent `project_id` server-side and verify `ProjectMember` membership (preventing IDOR).
- Secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`) must reside in `.env` (gitignored), validated at startup with minimum entropy checks, and never logged.
