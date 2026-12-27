# Optional personal/server zsh aliases, installed as ~/.zshaliases.server
# when the server component is selected. Values come from
# ~/.config/dotfiles/server.env (see modules/server/server.env.example).

# Workstation Ansible helpers (optional).
if [[ -n ${WORKSTATION_REPO:-} ]]; then
    alias wrun="make -C ${(q)WORKSTATION_REPO} run"          # apply the workstation playbook (asks for sudo)
    alias wdry="make -C ${(q)WORKSTATION_REPO} dry"          # show what the playbook would change
    alias wsync="make -C ${(q)WORKSTATION_REPO} sync-push"   # sync drift, commit and push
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
