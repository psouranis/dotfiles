#!/bin/sh
# Open files in Helix in a new Ghostty window: `e` in Yazi, which stays open.
# With HELIX_WORKSPACE=1 (`g W`), one folder (or no file) becomes the root and
# its file picker opens; otherwise the current folder is the root and the
# hovered/selected files open there.

set -eu

start_folder=$PWD
if [ "${HELIX_WORKSPACE:-}" = 1 ]; then
    if [ "$#" -eq 0 ]; then
        set -- -w "$PWD" "$PWD"
    elif [ "$#" -eq 1 ] && [ -d "$1" ]; then
        start_folder=$(CDPATH= cd -- "$1" && pwd)
        set -- -w "$start_folder" "$start_folder"
    else
        set -- -w "$PWD" "$@"
    fi
fi

if [ "$(uname -s)" = Darwin ]; then
    # Ghostty's AppleScript (1.3 or newer) opens it in the Ghostty that is
    # running. The command is typed into a shell, which knows where Helix is;
    # given as `command`, the window would stay after Helix quits.
    exec osascript - "$start_folder" "$@" <<'END'
on run argv
    set typed to " exec hx"
    repeat with i from 2 to count of argv
        set typed to typed & " " & quoted form of (item i of argv)
    end repeat
    set startFolder to item 1 of argv
    tell application "Ghostty"
        set cfg to new surface configuration
        set initial working directory of cfg to startFolder
        set initial input of cfg to typed & linefeed
        new window with configuration cfg
    end tell
end run
END
fi

# YAZI_WINDOW is only for Yazi's own window (init.lua).
unset YAZI_WINDOW
exec ghostty --window-width=140 --window-height=50 -e hx "$@"
