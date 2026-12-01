#!/usr/bin/env python3
"""Append a schema-validated structured message to .agent-ops/comms/messages.jsonl."""

import argparse
import datetime
import fcntl
import json
import pathlib
import sys

ALLOWED_TYPES = {
    "REQUEST",
    "RESPONSE",
    "UPDATE",
    "HANDOFF",
    "BLOCKED",
    "REVIEW",
    "BUG",
    "DECISION",
    "ESCALATION",
}


def find_repo_root(start: pathlib.Path) -> pathlib.Path:
    for candidate in [start, *start.parents]:
        if (candidate / ".agent-ops").is_dir():
            return candidate
    raise FileNotFoundError("Could not locate .agent-ops directory from current path.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Log a structured agent message.")
    parser.add_argument("--type", required=True, choices=sorted(ALLOWED_TYPES))
    parser.add_argument("--from", dest="sender", required=True)
    parser.add_argument("--to", dest="recipient", required=True)
    parser.add_argument("--cc", nargs="*", default=["master"])
    parser.add_argument("--task-id", default="N/A")
    parser.add_argument("--branch", default="")
    parser.add_argument("--summary", required=True)
    parser.add_argument("--artifact", action="append", default=[])
    parser.add_argument("--action-required", default="")
    parser.add_argument("--reply-to", default="")
    parser.add_argument("--verified", action="store_true")
    parser.add_argument("--repo-root", default="")
    args = parser.parse_args()

    root = pathlib.Path(args.repo_root).resolve() if args.repo_root else find_repo_root(pathlib.Path.cwd())
    comms_path = root / ".agent-ops" / "comms" / "messages.jsonl"
    comms_path.parent.mkdir(parents=True, exist_ok=True)

    cc_list = list(dict.fromkeys(args.cc if "master" in args.cc else [*args.cc, "master"]))

    with comms_path.open("a+", encoding="utf-8") as fh:
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX)
        fh.seek(0)
        existing_lines = [line for line in fh.read().splitlines() if line.strip()]
        msg_id = f"MSG-{len(existing_lines) + 1:04d}"
        record = {
            "id": msg_id,
            "timestamp": datetime.datetime.now(datetime.timezone.utc).astimezone().isoformat(timespec="seconds"),
            "type": args.type,
            "from": args.sender,
            "to": args.recipient,
            "cc": cc_list,
            "task_id": args.task_id,
            "branch": args.branch,
            "summary": args.summary,
            "artifacts": args.artifact,
            "reply_to": args.reply_to,
            "verified": args.verified,
            "action_required": args.action_required,
        }
        fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        fh.flush()
        fcntl.flock(fh.fileno(), fcntl.LOCK_UN)

    print(json.dumps(record, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
