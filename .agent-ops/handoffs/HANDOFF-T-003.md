# Handoff: T-003 — Phase 3 Wave 0 Frontend Scaffolding

- **Task ID:** `T-003`
- **Agent:** `frontend-agent`
- **Branch:** `agent/frontend/T-003-wave0-web-scaffold` (branched from `integration` @ `90eb06c`)
- **Status:** Scoped implementation complete; workspace `typecheck` / `build` / `test` / `format:check` / `lint` deferred to integration root (per Master guidance: `node_modules` is populated on the integration root, not inside isolated worktrees).

## Summary of Deliverables

Created the clean Wave 0 Vite + React + TypeScript + Tailwind v4 foundation in `apps/web/` (with zero domain UI and zero changes to `apps/web/package.json` or any forbidden paths):

- `apps/web/tsconfig.json`: Extends `../../tsconfig.base.json`, sets `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `module: "ESNext"`, `moduleResolution: "Bundler"`, `jsx: "react-jsx"`, `noEmit: true`, `types: ["vitest/globals"]`, `include: ["src"]`.
- `apps/web/src/vite-env.d.ts`: Declares `ImportMetaEnv.VITE_API_BASE_URL` for `import.meta.env` without requiring a direct `vite` package dependency in `apps/web/package.json`.
- `apps/web/vite.config.ts`: Configures `@vitejs/plugin-react`, `@tailwindcss/vite`, `server.port: 5173`, and `/api` proxy -> `http://localhost:4001`.
- `apps/web/vitest.config.ts`: Configures `@vitejs/plugin-react`, `environment: "jsdom"`, `globals: true`, and `include: ["src/**/*.test.{ts,tsx}"]`.
- `apps/web/index.html` & `apps/web/src/index.css`: HTML5 root entry (`/src/main.tsx`) and Tailwind v4 entry (`@import "tailwindcss";`).
- `apps/web/src/lib/apiClient.ts`: Exports `ApiError` and `apiFetch<T>()` using `import.meta.env.VITE_API_BASE_URL ?? "/api/v1"`, `credentials: "include"`, automatic JSON serialization for object bodies, and error normalization against `@apm/contracts` `ApiErrorBodySchema` / `ERROR_CODES`.
- `apps/web/src/lib/queryClient.ts`: Exports `createQueryClient()` and `queryClient` with `staleTime: 30_000`, `refetchOnWindowFocus: false`, and retry disabled for 4xx `ApiError` responses and mutations.
- `apps/web/src/app/App.tsx` & `apps/web/src/main.tsx`: Wraps routes in `QueryClientProvider` + `BrowserRouter`, mounts `/` rendering `"APM Tools — Wave 0 Foundation"` and `*` fallback view (no project, board, or auth UI).
- `apps/web/src/app/App.test.tsx`: Vitest + `@testing-library/react` smoke test verifying `<App />` renders the `"APM Tools — Wave 0 Foundation"` heading.

## Verification Evidence (Sandbox Worktree)

1. `git checkout -b agent/frontend/T-003-wave0-web-scaffold`
   - Exit code: `0` — Switched to branch `agent/frontend/T-003-wave0-web-scaffold`.
2. `pnpm install --offline --frozen-lockfile && pnpm --filter @apm/contracts build` (prior to Master guidance not to run `pnpm install` in isolated worktree)
   - Exit code: `1` — Failed with `ERR_PNPM_NO_OFFLINE_TARBALL` (`node_modules` is intentionally populated on integration root only).
3. Local Python JSON & Prettier-style check (`python3 -c '...'` on `apps/web/tsconfig.json` and all files under `apps/web/`)
   - Exit code: `0` — `tsconfig.json: valid JSON`; all 12 files under `apps/web/` end with trailing newline and have `long_lines=[]` (`<= 100` chars).
4. `git status -u`
   - Exit code: `0` — Only `apps/web/**` (excluding `apps/web/package.json`) and `.agent-ops/handoffs/HANDOFF-T-003.md` are created by this task (note: `.agent-ops/comms/messages.jsonl` was already dirty from session startup and was not touched).

## Integration / Reviewer Follow-Up Checks

Run on the `integration` root (where `node_modules` and built `@apm/contracts` are present):

- `pnpm --filter @apm/contracts build`
- `pnpm --filter @apm/web typecheck`
- `pnpm --filter @apm/web build`
- `pnpm --filter @apm/web test`
- `pnpm lint`
- `pnpm format:check`

---

## Addendum: ESLint 10 `no-useless-assignment` Fix

- **Branch:** `agent/frontend/T-003-lint-fix` (branched from `integration` @ `c2d7974`)
- **Finding Addressed:** `apps/web/src/lib/apiClient.ts:55:7 error The value assigned to 'rawBody' is not used in subsequent statements no-useless-assignment`
- **Change Applied:** In `apps/web/src/lib/apiClient.ts` (`normalizeApiError`), replaced `let rawBody: unknown = null;` with `let rawBody: unknown;` so `rawBody` is declared without a redundant initializer before being assigned in both `try` (`await response.json()`) and `catch` (`null`).
- **Verification Evidence (Sandbox Worktree):**
  1. Formatting & line check (`python3` + `node` on `apps/web/src/lib/apiClient.ts`)
     - Exit code: `0` — `lines=112 ends_with_newline=True long_lines=[]`; `line55: "  let rawBody: unknown;"`.
  2. `git diff --name-only` / `git status --short`
     - Exit code: `0` — Scoped strictly to `apps/web/src/lib/apiClient.ts` and `.agent-ops/handoffs/HANDOFF-T-003.md`.
  3. Note: `node_modules` is not present in this isolated worktree (and `pnpm install` was intentionally not run), so `pnpm lint` / `pnpm --filter @apm/web typecheck` / `pnpm format:check` must be re-verified on the `integration` root after merge.
