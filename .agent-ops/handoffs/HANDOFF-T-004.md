# HANDOFF — T-004: Phase 3 Wave 0 QA Test & Tooling Scaffolding

- **Task ID:** `T-004`
- **From:** `qa-test-agent`
- **To:** `master` (for `reviewer-integrator-agent` & integration verification)
- **Branch:** `agent/qa/T-004-wave0-test-scaffold` (branched from `integration` @ `c2d7974`)
- **Test Scaffold Commit SHA:** `f1ab582`

## Scoped Files Created

- `tests/tsconfig.json` — Extends `../tsconfig.base.json` with `module: "NodeNext"`, `moduleResolution: "NodeNext"`, `noEmit: true`, `include: ["./**/*.ts"]`.
- `tests/vitest.config.ts` — Vitest config targeting `["api/**/*.test.ts", "security/**/*.test.ts", "realtime/**/*.test.ts"]`.
- `tests/playwright.config.ts` — Playwright config with `testDir: "./e2e"`, Chromium-only project (`devices["Desktop Chrome"]`), `use.baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173"`, and `use.trace: "on-first-retry"`.
- `tests/api/health.test.ts` — Cross-package Wave 0 smoke test importing `createApp` from `@apm/api` and `HealthResponseSchema` from `@apm/contracts`, testing `GET /api/v1/health` via `supertest` (verifies `200`, `x-request-id`, and `HealthResponseSchema.parse` -> `{ status: "ok", db: "unconfigured" }`).
- `tests/e2e/smoke.spec.ts` — Minimal Wave 0 Playwright E2E placeholder visiting `/` and asserting heading `"APM Tools — Wave 0 Foundation"` is visible.
- `tests/security/.gitkeep` — Placeholder directory for future Wave 1+ security/RBAC test suites.
- `tests/realtime/.gitkeep` — Placeholder directory for future Bonus Socket.IO test suites.
- `.agent-ops/handoffs/HANDOFF-T-004.md` — This handoff artifact.

## Boundary Compliance

- No Wave 1+ feature or domain tests written (no auth, project, board, task, comment, notification, or WebSocket feature tests).
- Untouched forbidden paths: `tests/package.json`, `apps/**`, `packages/**`, `pnpm-lock.yaml`, `.agent-ops/comms/messages.jsonl`, `.agent-ops/state/*.json`.

## Verification Results (Worktree)

1. **JSON, line width (`<= 100`), and trailing newline check:**
   - Command: `python3 -c '...'` validating `tests/tsconfig.json` and checking all files under `tests/`.
   - Exit code: `0`
   - Observed output:
     - `tsconfig.json valid JSON`
     - `tests/api/health.test.ts: lines=21, max_len=85, ends_with_newline=True, over_100=[]`
     - `tests/e2e/smoke.spec.ts: lines=8, max_len=77, ends_with_newline=True, over_100=[]`
     - `tests/playwright.config.ts: lines=15, max_len=65, ends_with_newline=True, over_100=[]`
     - `tests/tsconfig.json: lines=9, max_len=37, ends_with_newline=True, over_100=[]`
     - `tests/vitest.config.ts: lines=7, max_len=84, ends_with_newline=True, over_100=[]`
     - `tests/security/.gitkeep`, `tests/realtime/.gitkeep`: `lines=0, ends_with_newline=True`
2. **`node_modules` check in worktree:**
   - Command: `ls -la node_modules tests/node_modules`
   - Observed: `No such file or directory` (per task instructions, `pnpm install` was not run inside the isolated worktree).

## Checks Deferred to `integration` Root

Because `node_modules` and localhost port binding (`http://localhost:5173`) require the `integration` root environment, Master / `reviewer-integrator-agent` must execute after merge to `integration`:

- `pnpm --filter @apm/contracts build && pnpm --filter @apm/api build`
- `pnpm --filter @apm/tests typecheck`
- `pnpm --filter @apm/tests test` (Vitest cross-package `tests/api/health.test.ts`)
- `pnpm lint` and `pnpm format:check`
- `pnpm --filter @apm/tests test:e2e` (with `@apm/web` dev/preview server running at `http://localhost:5173`, if Playwright Chromium browser is installed)

## Addendum — Review Fix (`REVIEW-T-004.md` `CHANGES_REQUESTED`)

- **Change:** Collapsed `tests/e2e/smoke.spec.ts` lines 5–7 onto a single line (`await expect(page.getByRole("heading", { name: "APM Tools — Wave 0 Foundation" })).toBeVisible();`) to comply with `.prettierrc` (`printWidth: 100`).
- **Verification (Worktree):**
  - Command: `python3` line-length & trailing-newline check on `tests/e2e/smoke.spec.ts`
  - Observed output: `lines=6, max_len=99, ends_with_newline=True, over_100=[]` (line 5 length = `99` chars including 2-space indent).
  - Note: `node_modules` is absent in this isolated worktree (per instructions, `pnpm install` was not run); final `pnpm format:check` remains deferred to `integration` root.
