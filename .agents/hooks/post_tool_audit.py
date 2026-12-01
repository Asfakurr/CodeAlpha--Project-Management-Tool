#!/usr/bin/env python3
"""PostToolUse hook: append compact tool audit record and validate JSON/Python syntax."""

import datetime
import json
import pathlib
import py_compile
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


def validate_written_file(path: pathlib.Path) -> str:
    if not path.is_file():
        return ""
    suffix = path.suffix.lower()
    if suffix == ".json":
        try:
            json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            return f"json_error: {exc}"
    elif suffix == ".py":
        try:
            py_compile.compile(str(path), doraise=True)
        except Exception as exc:
            return f"py_syntax_error: {exc}"
    return ""


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return 0

    root = resolve_root(payload)
    audit_file = root / ".agent-ops" / "audit" / "tool-events.jsonl"
    audit_file.parent.mkdir(parents=True, exist_ok=True)

    tool_call = payload.get("toolCall") or {}
    tool_name = tool_call.get("name", "")
    args = tool_call.get("args") or {}

    target = ""
    if tool_name == "run_command":
        target = (args.get("CommandLine") or "")[:240]
    elif tool_name in {"write_file", "edit_file"}:
        target = args.get("Path") or args.get("path") or ""

    syntax_check = ""
    if tool_name in {"write_file", "edit_file"} and target and not payload.get("error"):
        syntax_check = validate_written_file(pathlib.Path(target))

    entry = {
        "timestamp": datetime.datetime.now(datetime.timezone.utc).astimezone().isoformat(timespec="seconds"),
        "conversationId": payload.get("conversationId", ""),
        "stepIdx": payload.get("stepIdx"),
        "tool": tool_name,
        "target": target,
        "error": payload.get("error", ""),
        "syntax_check": syntax_check,
    }

    try:
        with audit_file.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except Exception:
        pass

    print("{}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
