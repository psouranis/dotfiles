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
| `~/.config/dotfiles/server.env` | `SERVER_HOST` | `hl`, `dps`/`dsh`/`dlogs -H`, SFTP desktop bookmark |
| | `SERVER_REPOS` | `rssify` |
| | `WORKSTATION_REPO`, `ML_WORKSPACE_REPO`, `PYTOOLS_DIR`, `OVERLEAF_URL` | server aliases (`wrun`, `wdry`, `wsync`, `mlup`, `pdfd`, `ov`) |
| | `GITHUB_USER`, `GITEA_API`, `GITEA_ORG`, `GITEA_SSH` | `mkrepo`, `gitboth` |
| `~/.zshenv.local` | `GITHUB_TOKEN`, `GITEA_TOKEN` | `mkrepo`, `gitboth`; **never commit** |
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
| `desktop` | MIME defaults, GTK bookmarks, Tiling Assistant layouts, Yazi app-menu entry |
| `commands` | All command scripts in `modules/commands/bin/` (generic + server tools) |
| `server` | Server aliases/env; adds `shell` and `commands` |
| `harnesser` | Personal harn catalog/profiles |

`core` = `shell git ghostty helix yazi tmux tools`. `server` automatically
adds `shell` and `commands`. For a company laptop, choose `core` and skip
`server` and `harnesser`; set your work Git identity in
`~/.gitconfig.local`.

## Local settings (untracked)

- `~/.gitconfig.local` — Git identity, credential helper, local hooks
- `~/.zshenv.local` — secrets/tokens; `~/.zshrc.local` — shell overrides
- `~/.config/dotfiles/server.env` — server host, repo paths and URLs
  (see `modules/server/server.env.example`; the installer can create it)
