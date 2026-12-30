# dotfiles template

Portable personal configuration for Linux and macOS: zsh, Ghostty, Helix,
Yazi, tmux, Starship, Atuin, btop/htop/glow, desktop defaults, commands and
optional server/harnesser helpers.

Each component lives under `modules/<component>/`; shared files are in
`shared/` and `scripts/`. The template contains no machine-specific paths,
usernames, secrets or repository URLs. Fork or clone it, then fill the
variables below on the machine.

## Before installing: variables to fill

`install.sh` prompts for most settings. Fill these files first for a
non-interactive one-command install (`./install.sh --all --yes`) or if the
corresponding optional tools should work. Missing variables are reported by
the installer and by the command itself.

| File | Variables | Needed by |
| --- | --- | --- |
| `~/.gitconfig.local` | `user.name`, `user.email`; optional `credential.helper`, `core.hooksPath`, `hooks.gitea` | `git` component; prompted interactively, or set `GIT_NAME`/`GIT_EMAIL` |
| `~/.config/dotfiles/server.env` | `SERVER_HOST` | `utils hl`, `dock ps/logs/sh -H`, SFTP desktop bookmark |
| | `SERVER_REPOS` | `utils rssify` |
| | `ML_WORKSPACE_REPO`, `PYTOOLS_DIR`, `OVERLEAF_URL` | optional server aliases (`mlup`, `pdfd`, `ov`) |
| | `GITHUB_USER`, `GITEA_API`, `GITEA_ORG`, `GITEA_SSH` | `repo new`, `repo both` |
| `~/.zshenv.local` | `GITHUB_TOKEN`, `GITEA_TOKEN` | `repo new`, `repo both`; **never commit** |
| `~/.config/harnesser/` | `local-llm.key`, `mem0-api-key`, `services.json` | `harnesser` local model, memory MCP and service sync; **never commit** |
| `~/.zshrc.local` | shell overrides | optional, machine-local |

Start `server.env` from `modules/server/server.env.example`:

```sh
mkdir -p ~/.config/dotfiles
cp modules/server/server.env.example ~/.config/dotfiles/server.env
chmod 600 ~/.config/dotfiles/server.env
```

Never commit tokens, keys, credentials or personal paths to the template.
Use `~/.zshenv.local`, `~/.gitconfig.local`, `~/.config/dotfiles/server.env`
and `~/.zshrc.local` (all ignored/untracked).

## Install

```sh
git clone <your-dotfiles-repo-url> ~/.dotfiles
cd ~/.dotfiles
./install.sh
```

The installer is interactive: choose components, then confirm every package,
oh-my-zsh, Yazi plugin/theme, Helix tool, Git identity and server setting.
Configs are installed as copies (no symlinks); re-running is safe and replaced files are backed up to `*.bak`.

After the variables above are filled, one-command non-interactive examples:

```sh
./install.sh --all --yes
./install.sh --core --yes
./install.sh --components shell,git,ghostty,helix,yazi,tmux,tools --yes
```

| Flag | Meaning |
| --- | --- |
| `--all` / `--core` | Select every component / the common set |
| `--components a,b` / `--skip a,b` | Pick or exclude components |
| `--list` | List components |
| `--no-install` | Copy configs only; no package/tool installs |
| `--yes` | Accept installation prompts (non-interactive; fill variables first) |
| `--dry-run` | Print planned actions; change nothing |
| `DOTFILES_HOME=/path` | Target a different home directory |
| `DOTFILES_NO_INSTALL=1` | Same as `--no-install` |

## Secrets check

Enable the tracked pre-commit hook after cloning:

```sh
git config core.hooksPath .githooks
```

CI runs the same scan on every push and pull request. Full local scans:
`./scripts/secret-scan.py` or `./scripts/secret-scan.py --history`.

Global Git hooks (Gitea sync checks and Git LFS) live in `modules/git/hooks`;
point `core.hooksPath` in `~/.gitconfig.local` at that folder to use them.

## Components

| Component | Installs |
| --- | --- |
| `shell` | zsh config, aliases, functions, tips, Starship |
| `git` | base `~/.gitconfig` and global hooks in `modules/git/hooks` (identity and `core.hooksPath` go in `~/.gitconfig.local`) |
| `ghostty` | Ghostty config and CSS |
| `helix` | Helix config, keys, themes and `.ignore` |
| `yazi` | Yazi config, keymaps, local plugins, themes and `.ignore` |
| `tmux` | tmux config/help, `hx-session`, `hx-tests` |
| `tools` | Atuin, btop, htop, glow, OpenCode CLI settings |
| `desktop` | MIME defaults, GTK bookmarks, Tiling Assistant layouts, helixyazi app entry (Linux) / ~/Applications/helixyazi.app (macOS) |
| `commands` | All command scripts in `modules/commands/bin/` (generic + server tools) |
| `server` | Server aliases/env; adds `shell` and `commands` |
| `harnesser` | Personal harn catalog/profiles |

`core` = `shell git ghostty helix yazi tmux tools`. `server` automatically
adds `shell` and `commands`. For a company laptop, choose `core` and skip
`server` and `harnesser`; set your work Git identity in
`~/.gitconfig.local`.

## Helix + Yazi

Catppuccin Mocha for both, extra Helix themes (`:theme`), matching Yazi themes
(`F3`), glow-rendered Markdown previews, Helix's built-in file explorer, the
official Yazi file-picker recipe (`C-y`), language servers for Python, Rust, Go,
TypeScript/JavaScript, C/C++, YAML, Bash, TOML, Lua, Markdown, JSON, CSS/SCSS,
HTML and Dockerfile, formatters (ruff, prettier, shfmt, stylua, clang-format,
taplo), debuggers for Python, Go, Rust and C/C++, git diffs with delta (`C-g`
lazygit, `Space B` blame, `Space g` changed files), `ast-grep` for structural
search/rewrite, and a tmux setup for panes, project sessions and tests. The
`helixyazi` app (Linux app-menu entry or `~/Applications/helixyazi.app` on
macOS) opens Yazi in Ghostty at the latest recent project (via the `recent`
Yazi plugin).

Usage highlights:

- `Space /` search text, `Space f` files, `Space S` workspace symbols,
  `Space a` code actions, `F2` rename symbol, `F12` definition, `F8` next
  diagnostic, `F5`/`F6` debug.
- `A-v` / `-` split Helix side by side / top-bottom; `A-h/j/k/l` move between
  panes.
- `hx-session [DIR]` opens or attaches to a tmux session for a project: Helix
  on the left, a terminal/tests pane on the right. tmux prefix is `C-Space`;
  `prefix ?` opens the tmux quick help, `prefix |` / `prefix -` split,
  `prefix h/j/k/l` move, `prefix T` opens a tests window, `prefix r` reloads
  the config. `hx-session --help` prints the same help; it is also in
  `modules/tmux/help.txt`.
- `hx-tests` runs the current project's tests, detected from pytest,
  `Cargo.toml`, `go.mod`, `package.json` or a Makefile `test:` target.
- `g w` in Yazi opens Helix rooted at the hovered/current folder (`g W` in a
  new Ghostty window); direnv projects load their `.envrc` automatically.
- `delta` is the git pager (configured in git), `ast-grep` is on PATH for
  structural searches (`ast-grep run -p '...' -l python .`).

Run `./install.sh` to install the dependencies (Homebrew on macOS) and copy the
configs. On Linux, `scripts/tools.sh` (offered by the installer) downloads
extra Helix tooling such as debuggers, formatters, linters and some language
servers.

## Local settings (untracked)

- `~/.gitconfig.local` — Git identity, credential helper, local hooks
- `~/.zshenv.local` — secrets/tokens; `~/.zshrc.local` — shell overrides
- `~/.config/dotfiles/server.env` — server host, repo paths and URLs
  (see `modules/server/server.env.example`; the installer can create it)
