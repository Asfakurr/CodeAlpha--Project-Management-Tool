---
name: verification-gate
description: >-
  Use this skill before emitting any HANDOFF, marking a task done, or reporting
  test/review completion to enforce evidence-backed verification.
---

# Verification Gate

No agent may claim work is complete, hand off a task, or mark a task `done` without observed command execution evidence.

## Requirements

1. **Run concrete checks** relevant to the change (syntax, lint, typecheck, unit tests, integration tests, or schema validation).
2. **Record exact evidence**:
   - For specialist handoffs: write `.agent-ops/handoffs/HANDOFF-<task-id>.md` with the exact commands run, exit codes, and summary output.
   - For reviews: write `.agent-ops/reports/REVIEW-<task-id>.md` with verdict (`APPROVED` or `CHANGES_REQUESTED`), checked files, and findings.
   - For QA passes: write `.agent-ops/reports/QA-<task-id>.md` with executed test suites, pass/fail counts, and defect references.
3. **Update task state** in `.agent-ops/state/tasks.json` only after the corresponding report exists and passes.
4. **Never fabricate or extrapolate** unrun checks, skipped assertions, or partial passes as full passes.
