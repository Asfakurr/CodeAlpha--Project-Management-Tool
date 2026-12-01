# APM Multi-Agent Team Rules

- Follow the root `AGENTS.md` governance rules, human approval gates, and `.agent-ops/` state protocols at all times.
- Stay strictly within the files and responsibilities assigned in your task brief and `.agent-ops/state/ownership.json`.
- Do not install dependencies, alter architecture, modify security boundaries, or touch governance files without explicit Master and Human approval.
- Log every inter-agent or Master coordination message to `.agent-ops/comms/messages.jsonl` using `.agents/skills/structured-comms/scripts/log_message.py` and mirror it via `send_message`.
- Never report completion without running verification commands and citing observed outputs.
