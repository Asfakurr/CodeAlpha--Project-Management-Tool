#!/usr/bin/env python3
"""SessionStart hook: inject current .agent-ops project state summary."""

import json
import pathlib
import sys


def resolve_root(payload: dict) -> pathlib.Path:
    candidates = []
    if payload.get("cwd"):
        candidates.append(pathlib.Path(payload["cwd"]))
    for wp in payload.get("workspacePaths") or []:
        candidates.append(pathlib.Path(wp))
    candidates.append(pathlib.Path(__file__).resolve().parents[2])
    for cand in candidates:
        for parent in [cand, *cand.parents]:
            if (parent / ".agent-ops").is_dir():
                return parent
    return pathlib.Path(__file__).resolve().parents[2]


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        payload = {}

    root = resolve_root(payload)
    tasks_file = root / ".agent-ops" / "state" / "tasks.json"
    comms_file = root / ".agent-ops" / "comms" / "messages.jsonl"

    phase = "unknown"
    task_counts: dict[str, int] = {}
    if tasks_file.is_file():
        try:
            data = json.loads(tasks_file.read_text(encoding="utf-8"))
            phase = data.get("phase", "unknown")
            for task in data.get("tasks", []):
                status = task.get("status", "unknown")
                task_counts[status] = task_counts.get(status, 0) + 1
        except Exception:
            phase = "unreadable"

    msg_count = 0
    escalations = 0
    if comms_file.is_file():
        for line in comms_file.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            msg_count += 1
            try:
                msg = json.loads(line)
                if msg.get("type") == "ESCALATION":
                    escalations += 1
            except Exception:
                pass

    summary = (
        f"[apm-team SessionStart] Phase: {phase} | "
        f"Tasks: {json.dumps(task_counts)} | "
        f"Comms logged: {msg_count} (escalations: {escalations}). "
        "Follow AGENTS.md boundaries, log structured messages to .agent-ops/comms/messages.jsonl, "
        "and never claim completion without verified command output."
    )
    print(json.dumps({"injectSteps": [{"systemMessage": {"systemMessage": summary}}]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
