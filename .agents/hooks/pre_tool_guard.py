#!/usr/bin/env python3
"""PreToolUse hook: enforce safety, secret protection, and human approval gates."""

import json
import pathlib
import re
import subprocess
import sys

DENY_CMD_PATTERNS = [
    (re.compile(r"\brm\s+-(?:[a-zA-Z]*r[a-zA-Z]*f|[a-zA-Z]*f[a-zA-Z]*r)[a-zA-Z]*\s+(?:/|~|\$HOME|\.\.|\.)(?=\s|$|/)"), "Destructive recursive delete blocked."),
    (re.compile(r"\bgit\s+push\b.*(?:\s--force\b|\s-f\b|\s--force-with-lease\b)"), "Force-push to Git remote is denied."),
    (re.compile(r"\bgit\s+reset\s+--hard\b"), "Destructive git reset --hard is denied."),
    (re.compile(r"\bgit\s+clean\s+-[a-zA-Z]*f"), "Destructive git clean -f is denied."),
    (re.compile(r"\b(DROP\s+DATABASE|DROP\s+SCHEMA|TRUNCATE\s+TABLE)\b", re.IGNORECASE), "Destructive SQL operation is denied."),
    (re.compile(r"\b(mkfs|dd\s+if=)\b"), "Low-level disk destructive command is denied."),
]

FORCE_ASK_CMD_PATTERNS = [
    (re.compile(r"\b(npm\s+(install|i|uninstall|remove)|yarn\s+(add|remove)|pnpm\s+(add|remove)|pip3?\s+install|brew\s+install)\b"), "Dependency installation/removal requires human approval."),
    (re.compile(r"\bgit\s+push\b"), "Pushing to a remote repository requires human approval."),
    (re.compile(r"\b(DROP\s+TABLE|ALTER\s+TABLE\s+.*\s+DROP)\b", re.IGNORECASE), "Schema drop operation requires human approval."),
]

GOVERNANCE_REL_PREFIXES = (
    "AGENTS.md",
    ".agents/hooks.json",
    ".agents/hooks/",
    ".agent-ops/state/ownership.json",
)

SECRET_BASENAME_RE = re.compile(r"^(\.env(\..+)?|.*\.(pem|key|p12|pfx))$", re.IGNORECASE)
SAFE_SECRET_EXAMPLES = {".env.example", ".env.sample", ".env.template"}


def resolve_root(payload: dict) -> pathlib.Path:
    candidates = []
    if payload.get("cwd"):
        candidates.append(pathlib.Path(payload["cwd"]))
    for wp in payload.get("workspacePaths") or []:
        candidates.append(pathlib.Path(wp))
    candidates.append(pathlib.Path(__file__).resolve().parents[2])
    for cand in candidates:
        for parent in [cand, *cand.parents]:
            if (parent / ".agent-ops").is_dir() or (parent / ".git").exists():
                return parent
    return pathlib.Path(__file__).resolve().parents[2]


def current_git_branch(cwd: pathlib.Path) -> tuple[str, bool]:
    try:
        branch = subprocess.check_output(
            ["git", "-C", str(cwd), "rev-parse", "--abbrev-ref", "HEAD"],
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        has_head = (
            subprocess.call(
                ["git", "-C", str(cwd), "rev-parse", "--verify", "HEAD"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            == 0
        )
        return branch, has_head
    except Exception:
        return "", False


def check_file_tool(tool_name: str, args: dict, root: pathlib.Path) -> dict:
    raw_path = args.get("Path") or args.get("path") or ""
    if not raw_path:
        return {"decision": "allow"}
    path_obj = pathlib.Path(raw_path)
    name = path_obj.name
    if SECRET_BASENAME_RE.match(name) and name.lower() not in SAFE_SECRET_EXAMPLES:
        return {
            "decision": "deny",
            "reason": f"Direct {tool_name} on secret file '{name}' is blocked by security policy.",
        }

    try:
        rel = str(path_obj.resolve().relative_to(root.resolve())).replace("\\", "/")
    except Exception:
        rel = raw_path.replace("\\", "/")

    for prefix in GOVERNANCE_REL_PREFIXES:
        if rel == prefix or rel.startswith(prefix):
            return {
                "decision": "force_ask",
                "reason": f"Modifying governance/permission file '{rel}' requires explicit human approval.",
            }
    return {"decision": "allow"}


def check_run_command(args: dict, payload: dict, root: pathlib.Path) -> dict:
    cmd = args.get("CommandLine") or ""
    if args.get("BypassSandbox") is True:
        return {
            "decision": "force_ask",
            "reason": "Running a command outside the sandbox requires explicit human approval.",
        }
    for pattern, reason in DENY_CMD_PATTERNS:
        if pattern.search(cmd):
            return {"decision": "deny", "reason": reason}
    for pattern, reason in FORCE_ASK_CMD_PATTERNS:
        if pattern.search(cmd):
            return {"decision": "force_ask", "reason": reason}

    if re.search(r"\bgit\s+(commit|merge|rebase|cherry-pick)\b", cmd):
        cwd = pathlib.Path(payload.get("cwd") or root)
        branch, has_head = current_git_branch(cwd)
        if branch == "main" and has_head:
            return {
                "decision": "force_ask",
                "reason": "Direct commit/merge/rebase on protected 'main' branch requires explicit human approval.",
            }
    return {"decision": "allow"}


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except Exception as exc:
        print(json.dumps({"decision": "deny", "reason": f"Invalid hook input JSON: {exc}"}))
        return 0

    root = resolve_root(payload)
    tool_call = payload.get("toolCall") or {}
    tool_name = tool_call.get("name", "")
    args = tool_call.get("args") or {}

    if tool_name == "run_command":
        result = check_run_command(args, payload, root)
    elif tool_name in {"write_file", "edit_file"}:
        result = check_file_tool(tool_name, args, root)
    elif tool_name == "read_file":
        raw_path = args.get("Path") or args.get("path") or ""
        name = pathlib.Path(raw_path).name if raw_path else ""
        if name and SECRET_BASENAME_RE.match(name) and name.lower() not in SAFE_SECRET_EXAMPLES:
            result = {"decision": "deny", "reason": f"Direct read_file on secret file '{name}' is blocked by security policy."}
        else:
            result = {"decision": "allow"}
    else:
        result = {"decision": "allow"}

    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
