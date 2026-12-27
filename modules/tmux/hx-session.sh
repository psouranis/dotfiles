#!/bin/sh
# Open (or attach to) a tmux session for a project: Helix in the main pane,
# a terminal/tests pane on the right, both rooted in the project folder and
# inside its direnv environment when the folder has an allowed .envrc.
# Usage: hx-session [DIRECTORY]

set -eu

case "${1:-}" in
-h | --help)
    if [ -r "${TMUX_HELP:-$HOME/.config/tmux/help.txt}" ]; then
        exec cat "${TMUX_HELP:-$HOME/.config/tmux/help.txt}"
    fi
    echo "Usage: hx-session [DIRECTORY]   (tmux help: ~/.config/tmux/help.txt)"
    exit 0
    ;;
esac

root=$(CDPATH='' cd -- "${1:-.}" && pwd)
name=$(printf '%s' "${root##*/}" | tr -c 'A-Za-z0-9_-' '_')
[ -n "$name" ] || name=workspace

attach() {
    if [ -n "${TMUX:-}" ]; then
        exec tmux switch-client -t "=$name"
    fi
    exec tmux attach-session -t "=$name"
}

if tmux has-session -t "=$name" 2>/dev/null; then
    attach
fi

has_envrc() {
    dir=$1
    while :; do
        [ -f "$dir/.envrc" ] && return 0
        [ "$dir" = / ] && return 1
        dir=$(dirname "$dir")
    done
}

# These strings run under `sh -c` in the panes, so "$1" is expanded there.
# shellcheck disable=SC2016
if command -v direnv >/dev/null 2>&1 && has_envrc "$root"; then
    editor='exec direnv exec "$1" hx -w "$1" "$1"'
    terminal='exec direnv exec "$1" "${SHELL:-sh}"'
else
    editor='exec hx -w "$1" "$1"'
    terminal='exec "${SHELL:-sh}"'
fi

tmux new-session -d -s "$name" -n editor -c "$root" sh -c "$editor" sh "$root"
left=$(tmux list-panes -t "=$name":editor -F '#{pane_id}' | head -n 1)
right=$(tmux split-window -d -h -l 35% -t "$left" -c "$root" -P -F '#{pane_id}' sh -c "$terminal" sh "$root")
tmux select-pane -t "$left" -T helix
tmux select-pane -t "$right" -T "terminal / tests"
tmux select-pane -t "$left"

attach
