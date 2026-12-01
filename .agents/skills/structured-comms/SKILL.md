---
name: structured-comms
description: >-
  Use this skill when any agent sends or logs a structured team message
  (REQUEST, RESPONSE, UPDATE, HANDOFF, BLOCKED, REVIEW, BUG, DECISION, or
  ESCALATION) or creates a handoff artifact in .agent-ops/.
---

# Structured Team Communication & Audit Logging

All inter-agent and agent-to-Master coordination must be structured and logged to `.agent-ops/comms/messages.jsonl` so the Master Agent and Human maintain a complete audit trail.

## Allowed Message Types

- `REQUEST` — Ask another role (via Master or approved peer channel) for a contract, fixture, or clarification.
- `RESPONSE` — Reply to a `REQUEST`, referencing the original `id`.
- `UPDATE` — Progress note, commit SHA, or status change.
- `HANDOFF` — Transfer of completed, locally verified work to the next owner; requires a `.agent-ops/handoffs/HANDOFF-<task-id>.md` file.
- `BLOCKED` — Halted due to missing dependency, contract mismatch, or ambiguity.
- `REVIEW` — Code review verdict (`APPROVED` or `CHANGES_REQUESTED`) referencing `.agent-ops/reports/REVIEW-<task-id>.md`.
- `BUG` — Reproducible defect report referencing `.agent-ops/reports/QA-<task-id>.md`.
- `DECISION` — Recorded architectural or conflict resolution referencing `.agent-ops/decisions/ADR-*.md`.
- `ESCALATION` — Human-approval-required item routed through Master.

## Steps

1. Run the helper script to append a validated message entry to `.agent-ops/comms/messages.jsonl`:

```bash
python3 .agents/skills/structured-comms/scripts/log_message.py \
  --type HANDOFF \
  --from "<your-role>" \
  --to "<recipient-role>" \
  --task-id "<T-XXX>" \
  --summary "<concise summary>" \
  --branch "<git-branch>" \
  --artifact ".agent-ops/handoffs/HANDOFF-<T-XXX>.md"
```

2. Send the matching structured summary to Master (and target peer if instructed) via `send_message`, referencing the generated `MSG-...` ID.
