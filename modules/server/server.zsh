# Optional personal/server zsh aliases, installed as ~/.zshaliases.server
# when the server component is selected. Values come from
# ~/.config/dotfiles/server.env (see modules/server/server.env.example).

# Workstation Ansible helpers (optional; work from any directory).
if [[ -n ${WORKSTATION_REPO:-} ]]; then
    alias wedit="workstation-edit"                         # open the workstation repo in Helix
    alias wrun="workstation-run"                           # apply the workstation playbook (asks for sudo)
    alias wdry="workstation-dry"                           # show what the playbook would change
    alias wconfig="workstation-config"                     # copy dotfiles and wrappers into home (no sudo)
    alias wcheck="workstation-check"                       # syntax + Katopsi blueprint check
    alias wlint="workstation-lint"                         # ansible-lint
    alias wmanual="workstation-manual"                     # preview the blueprint
    alias wblueprint="workstation-blueprint"               # build site/
    alias wpublish="workstation-publish"                   # build and publish the blueprint
    alias wtest="workstation-test"                         # clean-container install test
    alias wtestfull="workstation-test --full"              # full test including CPython build
    alias wtags="workstation-tags"                         # list available tags
    alias wonly="workstation-only"                         # run selected tags, e.g. wonly TAGS=desktop
    alias wsyncreport="workstation-sync --report"          # report drift only
    alias wsyncapply="workstation-sync --apply"            # record drift in synced.yml
    alias wsync="workstation-sync"                         # sync-apply, commit and push
    alias whelp="make -C ${(q)WORKSTATION_REPO} help"      # list Makefile targets
fi

# Self-hosted Overleaf (optional).
if [[ -n ${OVERLEAF_URL:-} ]] && (( $+commands[xdg-open] )); then
    alias ov="xdg-open ${(q)OVERLEAF_URL}"
fi

# ML workspace (Docker, optional).
if [[ -n ${ML_WORKSPACE_REPO:-} ]]; then
    alias mlup="make -C ${(q)ML_WORKSPACE_REPO} up"
fi

# PDF tools (optional; requires uv and pytools scripts).
if [[ -n ${PYTOOLS_DIR:-} ]]; then
    alias pdfd="uv run --script ${(q)PYTOOLS_DIR}/scripts/pdf_invert.py"
fi
