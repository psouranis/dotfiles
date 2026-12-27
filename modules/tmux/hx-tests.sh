#!/bin/sh
# Run the current project's tests, auto-detected from the folder:
# Python pytest, Cargo, Go, bun/npm, or a Makefile `test:` target.
# Extra arguments are passed to the test command.

set -eu

if [ -f pyproject.toml ] || [ -f pytest.ini ] || [ -d tests ]; then
    if [ -x .venv/bin/pytest ]; then
        exec .venv/bin/pytest "$@"
    fi
    if command -v uv >/dev/null 2>&1 && [ -f uv.lock ]; then
        exec uv run pytest "$@"
    fi
    if command -v pytest >/dev/null 2>&1; then
        exec pytest "$@"
    fi
    exec python3 -m pytest "$@"
elif [ -f Cargo.toml ]; then
    exec cargo test "$@"
elif [ -f go.mod ]; then
    exec go test ./... "$@"
elif [ -f package.json ]; then
    if [ -f bun.lock ] || [ -f bun.lockb ]; then
        exec bun run test "$@"
    fi
    exec npm test -- "$@"
elif [ -f Makefile ] && grep -qE '^[[:space:]]*test[[:space:]]*:' Makefile; then
    exec make test "$@"
else
    echo "hx-tests: no test runner detected (looked for Python/pytest, Cargo.toml, go.mod, package.json, Makefile test target)" >&2
    exit 1
fi
