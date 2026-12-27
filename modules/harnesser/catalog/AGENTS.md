# Where changes happen

Inside a project repo, make changes in a worktree from `agent-wt new <slug>`,
never the main checkout. Remove it with `agent-wt rm <slug>` once accepted;
never force-remove one with uncommitted changes — report it instead.

Not a repo? `git init` only a real project directory the owner named. Never
init `$HOME`, `~/.harnesser`, `~/.config`, `~/.local`, or a downloaded or
extracted archive. Nowhere to put a worktree: say so and edit in place.

Never commit, amend, push, rebase, reset, stash, or switch branches unless the
owner asks for that exact operation.

# Session memory

The `memory` MCP server is the self-hosted Mem0 session memory
(`memory_search`, `memory_add`, `memory_list`, `memory_delete`,
`memory_export`). Use `memory_search` before relying on prior-session
context or asking the user to repeat background; use `memory_add` for durable
facts, preferences and decisions worth carrying into future sessions (not
transient details, and never secrets, passwords, keys or tokens). Prefer
`memory_search` over guessing; `memory_export` gives a portable Markdown/JSONL
copy.

# Handoffs

Subagents run in the background and report when idle. Wait for the report;
never poll, sleep, or loop. Hand over plan text, file list, and diff only —
never a session transcript.

Same failure twice: stop. Report the command, the error, both attempts, and
the smallest question that unblocks it. Do not retry a third time or swap
models to escape it.

# Reasoning

Think only as long as needed to choose the next action. State the decision
and act; do not enumerate approaches or narrate abandoned ideas.

# Evidence

Name the commands you ran and their results, and what you did not check. No
success claim without evidence. A subagent's self-verdict is not evidence.

`local/qwen4-256k` does mechanical work; planner, architect and auditor use their
configured models. If the local engine is down, report it and stop — do not
silently fall back.

# Scope

Smallest change that fully solves the task. No speculative abstraction, no
"for later" code, no new dependency the plan has not justified, no refactor
outside the task. Trivial task: say so and do the one-step version.

The plan/build/audit pipeline lives in `architect.md`. Use that agent for
multi-file changes, new behavior, or anything touching security, data,
dependencies, or money. Everything else is handled directly.

Voice and mode switching are opt-in per prompt. No style rules live here.
