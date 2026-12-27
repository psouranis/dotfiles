---
name: session-notes
description: "Read other OpenCode sessions' notes and history without shell or database. Use for \"what did we do before\", \"last session\", \"find where we discussed X\", or before asking the user to repeat context."
---

# session-notes

Two tools do the work. Never reach for bash, glob, grep, the SQLite file, or
`opencode session` commands for this.

## Find

Call `tools.sessions.find`:

- `{ query: "words" }` — title and message text, newest first.
- `{ query: "words", agent: "architect", days: 30 }` — narrow by agent and time.
- `{ directory: "/path/to/project" }` — one project only.
- `{ messages: false }` — titles only, when searching titles is enough.
- `{ limit: 5 }` — keep the result small.

Each hit gives: session id, date, agent, model, directory, title, and one
matching snippet. Use dates and titles to pick the right one; do not read
several sessions "just in case".

## Read

Call `tools.sessions.read` with one id:

- `{ sessionID: "ses_…", limit: 20 }` — recent turns.
- `{ sessionID: "ses_…", query: "deploy" }` — only matching messages.

The result is plain conversation text, oldest first.

## Rules

- Search first, then read at most two sessions. Quote the relevant lines; do
  not summarise an entire history the user did not ask for.
- Notes about *what was learned*, not raw chat, live in the repo's `AGENTS.md`
  and docs: search them there before claiming history is missing.
- If both tools return nothing, say "no matching session" and state the
  filters used. Do not fall back to shell search.
- Never use these tools to read a session the user did not point at when the
  content is unrelated to the task.
