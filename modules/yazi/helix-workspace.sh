#!/bin/sh
# Open Helix from Yazi with an explicit workspace folder (`g w`): one hovered
# folder (or no file) becomes the root and its file picker opens; otherwise
# the current folder is the root and the hovered/selected files open there.

set -eu

if [ "$#" -eq 0 ]; then
    exec hx -w "$PWD" "$PWD"
elif [ "$#" -eq 1 ] && [ -d "$1" ]; then
    root=$(CDPATH= cd -- "$1" && pwd)
    exec hx -w "$root" "$root"
else
    exec hx -w "$PWD" "$@"
fi
