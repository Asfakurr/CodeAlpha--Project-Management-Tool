#!/usr/bin/env python3
"""Stop hook: prevent stopping if tasks are marked 'done' without verification reports."""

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
        print("{}")
        return 0

    if payload.get("continuationActive") is True:
        print("{}")
        return 0

    if payload.get("terminationReason") != "NO_TOOL_CALL":
        print("{}")
        return 0

    root = resolve_root(payload)
    tasks_file = root / ".agent-ops" / "state" / "tasks.json"
    if not tasks_file.is_file():
        print("{}")
        return 0

    try:
        tasks_data = json.loads(tasks_file.read_text(encoding="utf-8"))
    except Exception:
        print(json.dumps({
            "decision": "continue",
            "reason": "Verification gate: .agent-ops/state/tasks.json is invalid JSON. Fix it before finishing."
        }))
        return 0

    unverified = []
    for task in tasks_data.get("tasks", []):
        if task.get("status") == "done":
            report = task.get("verification_report")
            if not report:
                unverified.append(task.get("id", "unknown"))
                continue
            report_path = (root / report) if not pathlib.Path(report).is_absolute() else pathlib.Path(report)
            if not report_path.is_file() or report_path.stat().st_size == 0:
                unverified.append(task.get("id", "unknown"))

    if unverified:
        print(json.dumps({
            "decision": "continue",
            "reason": (
                f"Verification gate blocked completion: task(s) {unverified} are marked 'done' "
                "without an existing non-empty verification report in .agent-ops/reports/."
            ),
        }))
        return 0

    print("{}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
