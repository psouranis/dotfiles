---
description: Hand off this session and open a forked session that continues it
agent: build
---

Handoff for the current project (cwd: project root).

1. Read the current session id from `OPENCODE_SESSION_ID` (echo it; do not
   guess).
2. Export the session for reference:
   `opencode export "$OPENCODE_SESSION_ID" --sanitize > /tmp/opencode-handoff-$(basename "$PWD").json`
3. Overwrite `HANDOFF.md` in the project root with:
   - what was asked, in the user's own words, in order;
   - what is done, what is in progress, what is still open;
   - decisions the user made, kept verbatim;
   - files touched and their state (staged/uncommitted/committed);
   - the export path from step 2.
4. Fork the session and open the fork:
   ```sh
   FORK=$(opencode api post "/api/session/$OPENCODE_SESSION_ID/fork" -d '{}' \
     | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["id"])')
   opencode api post "/api/session/$FORK/view"
   ```
5. Reply once with: the fork session id, `HANDOFF.md` path, the export path,
   and “continue in the new session”. Do not ask questions first; use the
   current conversation and `git status`/`git diff`.
