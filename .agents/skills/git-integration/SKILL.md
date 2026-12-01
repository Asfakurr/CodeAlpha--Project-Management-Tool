---
name: git-integration
description: >-
  Use this skill when creating agent task branches, preparing commits for
  review, merging reviewed branches into integration, or resolving merge conflicts.
---

# Git Collaboration & Integration Workflow

## Branch Rules

- `main`: Protected baseline and release branch. Agents must never commit directly to `main`.
- `integration`: Shared integration and QA verification branch. Only merged by Master or the `reviewer-integrator-agent` after `REVIEW` = `APPROVED`.
- `agent/<role>/<task-id>-<slug>`: Isolated feature/task branch created from `integration` (or `main` before `integration` advances) inside a `Workspace: "share"` subagent workspace.

## Specialist Commit Steps

1. Verify current branch matches `agent/<role>/<task-id>-...`.
2. Confirm `git status` and `git diff --name-only` only touch your assigned paths.
3. Run task verification checks (`verification-gate` skill).
4. Commit scoped changes with a clear message referencing `<task-id>`.
5. Emit a `HANDOFF` message with branch name and commit SHA.

## Integration Steps (Master / `reviewer-integrator-agent`)

1. Inspect `git diff integration...<agent-branch>` and verify path ownership & acceptance criteria.
2. Record `.agent-ops/reports/REVIEW-<task-id>.md` (`APPROVED` or `CHANGES_REQUESTED`).
3. Only when `APPROVED`: merge `<agent-branch>` into `integration` (`--no-ff`), resolve minor mechanical conflicts if safe, or emit `BLOCKED` / `ESCALATION` if architectural/contract conflicts arise.
4. Trigger `qa-test-agent` on `integration` before marking tasks `done`.
