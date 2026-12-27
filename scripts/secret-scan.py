#!/usr/bin/env python3
"""Scan repository content for likely secrets without printing the values.

Usage:
  scripts/secret-scan.py             # tracked files in the index
  scripts/secret-scan.py --staged    # files staged for commit
  scripts/secret-scan.py --history   # every blob reachable from any ref
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import PurePosixPath

# High-confidence secret formats.
CONTENT_RULES = [
    ("private key block", re.compile(r"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----")),
    ("PuTTY private key", re.compile(r"PuTTY-User-Key-File-[0-9]+:")),
    (
        "GitHub token",
        re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b"),
    ),
    ("GitLab token", re.compile(r"\bglpat-[A-Za-z0-9_-]{20,}\b")),
    ("AWS access key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("Slack token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b")),
    ("Stripe live key", re.compile(r"\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b")),
    ("API secret key", re.compile(r"\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{30,}\b")),
    ("npm token", re.compile(r"\bnpm_[A-Za-z0-9]{30,}\b")),
    ("PyPI token", re.compile(r"\bpypi-[A-Za-z0-9_-]{20,}\b")),
    (
        "JWT",
        re.compile(
            r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"
        ),
    ),
    (
        "URL with credentials",
        re.compile(r"\b[a-z][a-z0-9+.-]*://[^/\s:@]+:[^/\s@]+@[^/\s]+"),
    ),
]

# Generic assignments: flag only literal-looking values, not placeholders.
GENERIC_QUOTED = re.compile(
    r"""(?i)\b(?:password|passwd|pwd|secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)\b\s*[:=]\s*["']([^"'\s]{6,})["']"""
)
GENERIC_ENV = re.compile(
    r"""(?m)(?:^|[\s;])(?:export\s+)?[A-Z][A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*\s*[:=]\s*["']?([A-Za-z0-9_./+=:@-]{8,})["']?(?=[\s"']|$)"""
)
GENERIC_HINT = re.compile(r"(?i)secrets?[-_ ]?scan:\s*(?:ignore|allow)")

SENSITIVE_NAMES = [
    (re.compile(r"(?:^|/)\.env$"), "env file"),
    (
        re.compile(r"(?:^|/)\.env\.(?!example$|sample$|template$|dist$)[^/]+$"),
        "env file",
    ),
    (re.compile(r"(?:^|/)[^/]+\.env$"), "env file"),
    (re.compile(r"\.(?:key|pem|p12|pfx|kdbx)$", re.I), "key or certificate file"),
    (
        re.compile(r"(?:^|/)(?:id_rsa|id_ed25519|id_ecdsa|id_dsa)$"),
        "SSH private key file",
    ),
    (
        re.compile(r"(?:^|/)(?:\.netrc|\.npmrc|\.pypirc|\.git-credentials)$"),
        "credential file",
    ),
    (
        re.compile(r"(?:^|/)(?:\.zshenv\.local|\.zshrc\.local|\.gitconfig\.local)$"),
        "machine-local config",
    ),
]

PLACEHOLDER_WORDS = (
    "example",
    "sample",
    "placeholder",
    "changeme",
    "change_me",
    "redacted",
    "dummy",
    "fake",
    "your_",
    "your-",
    "xxx",
)


def git(*args: str) -> bytes:
    proc = subprocess.run(
        ["git", *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", "replace").strip()
        sys.exit(f"secret-scan: git {' '.join(args)} failed: {err}")
    return proc.stdout


def decode_path(raw: bytes) -> str:
    return raw.decode("utf-8", "surrogateescape")


def check_name(path: str) -> list[tuple[str, int, str]]:
    findings = []
    for rx, desc in SENSITIVE_NAMES:
        if rx.search(path):
            findings.append((path, 0, desc))
            break
    return findings


def looks_placeholder(value: str) -> bool:
    low = value.lower()
    if any(word in low for word in PLACEHOLDER_WORDS):
        return True
    if re.fullmatch(r"[A-Z][A-Z0-9_]*_[A-Z0-9_]+", value):
        return True
    return any(ch in value for ch in "<>${}") or "..." in value


def scan_text(path: str, text: str) -> list[tuple[str, int, str]]:
    findings = []
    for lineno, line in enumerate(text.splitlines(), 1):
        if GENERIC_HINT.search(line):
            continue
        for desc, rx in CONTENT_RULES:
            if rx.search(line):
                findings.append((path, lineno, desc))
                break
        else:
            for rx in (GENERIC_QUOTED, GENERIC_ENV):
                match = rx.search(line)
                if match and not looks_placeholder(match.group(1)):
                    findings.append((path, lineno, "literal secret assignment"))
                    break
    return findings


def scan_blob(path: str, data: bytes) -> list[tuple[str, int, str]]:
    findings = check_name(path)
    if b"\0" in data[:8192]:
        return findings
    text = data.decode("utf-8", "replace")
    findings.extend(scan_text(path, text))
    return findings


def scan_paths(paths: list[str]) -> list[tuple[str, int, str]]:
    findings = []
    for path in paths:
        data = git("show", f":{path}")
        findings.extend(scan_blob(path, data))
    return findings


def scan_working_tree() -> list[tuple[str, int, str]]:
    out = git("ls-files", "-z")
    paths = [decode_path(p) for p in out.split(b"\0") if p]
    return scan_paths(paths)


def scan_staged() -> list[tuple[str, int, str]]:
    out = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z")
    paths = [decode_path(p) for p in out.split(b"\0") if p]
    return scan_paths(paths)


def scan_history() -> list[tuple[str, int, str]]:
    findings = []
    seen_blobs: set[str] = set()
    out = git("rev-list", "--objects", "--all")
    for raw in out.splitlines():
        parts = raw.split(b" ", 1)
        if not parts:
            continue
        oid = parts[0].decode("ascii", "replace")
        path = decode_path(parts[1]) if len(parts) > 1 else oid
        if path and path != oid:
            findings.extend(check_name(path))
        if oid in seen_blobs:
            continue
        seen_blobs.add(oid)
        if git("cat-file", "-t", oid).strip() != b"blob":
            continue
        findings.extend(scan_blob(path, git("cat-file", "blob", oid)))
    return findings


def main(argv: list[str]) -> int:
    if len(argv) > 1:
        mode = argv[1]
        if mode == "--staged":
            findings = scan_staged()
        elif mode == "--history":
            findings = scan_history()
        else:
            print(f"secret-scan: unknown option: {mode}", file=sys.stderr)
            return 2
    else:
        findings = scan_working_tree()

    seen: set[tuple[str, int, str]] = set()
    for path, lineno, desc in findings:
        key = (path, lineno, desc)
        if key in seen:
            continue
        seen.add(key)
        location = f"{path}:{lineno}" if lineno else path
        print(f"{location}: possible secret ({desc})", file=sys.stderr)

    if seen:
        print(
            "secret-scan: remove the value, or rotate it if it was ever pushed.",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
