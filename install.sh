#!/usr/bin/env bash
# Flexible dotfiles installer.
#
# Copies configs into $HOME, with optional prompts to install missing tools,
# oh-my-zsh, Yazi plugins/themes and Helix's extra language tools. Nothing is
# installed unless you say yes. Works on Linux and macOS.
#
# Usage:
#   ./install.sh                         interactive component picker
#   ./install.sh --core                  shell, git, ghostty, helix, yazi, tmux, tools
#   ./install.sh --all                   every component
#   ./install.sh --components shell,helix,yazi,tmux --no-install
#   ./install.sh --skip desktop,server,harnesser --components all
#
# Components:
#   shell      zsh, aliases, functions, tips, Starship
#   git        base gitconfig (identity goes in ~/.gitconfig.local)
#   ghostty    Ghostty config and CSS
#   helix      Helix config, keys, themes and .ignore
#   yazi       Yazi config, keymaps, local plugins, themes and .ignore
#   tmux       tmux config/help and hx-session/hx-tests wrappers
#   tools      Atuin, btop, htop, glow and OpenCode CLI settings
#   desktop    Linux MIME defaults, GTK bookmarks, Tiling Assistant layouts and helixyazi app entry (Linux) / app bundle (macOS)
#   commands   all command scripts (modules/commands/bin/)
#   server     server env/aliases (adds shell and commands; configured by ~/.config/dotfiles/server.env)
#   harnesser  harn catalog/profiles (personal OpenCode profiles)
#
# Options:
#   --all                  select all components
#   --core                 select shell,git,ghostty,helix,yazi,tmux,tools
#   --components LIST      comma/space separated component names or numbers
#   --skip LIST            remove components from the selection
#   --list                 list components and exit
#   --yes, -y              answer yes to install prompts (uses defaults)
#   --no-install           only copy config files; skip package/tool/plugin installs and local setup prompts
#   --dry-run, -n          print what would happen; change nothing
#   --help, -h             show this help
#
# Environment:
#   DOTFILES_NO_INSTALL=1  same as --no-install
#   DOTFILES_HOME          alternate target home (default: $HOME)
#   GIT_NAME, GIT_EMAIL    defaults for ~/.gitconfig.local when configuring git

set -u

REPO=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
TARGET_HOME=${DOTFILES_HOME:-$HOME}
TARGET_HOME=${TARGET_HOME%/}
NO_INSTALL=${DOTFILES_NO_INSTALL:+1}
ASSUME_YES=0
DRY_RUN=0
SELECTION=""
SKIP=""
SELECTED=""

ALL_COMPONENTS="shell git ghostty helix yazi tmux tools desktop commands server harnesser"
CORE_COMPONENTS="shell git ghostty helix yazi tmux tools"

say() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

usage() { sed -n '2,42p' "$0" | sed 's/^# \{0,1\}//'; }

component_desc() {
    case "$1" in
        shell) echo "zsh config, aliases, functions, tips + Starship" ;;
        git) echo "base gitconfig (user values go in ~/.gitconfig.local)" ;;
        ghostty) echo "Ghostty config and CSS" ;;
        helix) echo "Helix config, keys, themes and .ignore" ;;
        yazi) echo "Yazi config, keymaps, local plugins, themes and .ignore" ;;
        tmux) echo "tmux config/help + hx-session/hx-tests wrappers" ;;
        tools) echo "Atuin, btop, htop, glow and OpenCode CLI settings" ;;
        desktop) echo "MIME defaults, GTK bookmarks, Tiling layouts, helixyazi app entry (Linux) / app bundle (macOS)" ;;
        commands) echo "command scripts from modules/commands/bin/" ;;
        server) echo "server aliases/env (adds shell and commands; uses ~/.config/dotfiles/server.env)" ;;
        harnesser) echo "harn catalog/profiles" ;;
        *) return 1 ;;
    esac
}

list_components() {
    local i=1 c
    printf 'Components:\n'
    for c in $ALL_COMPONENTS; do
        printf '  %2d) %-10s %s\n' "$i" "$c" "$(component_desc "$c")"
        i=$((i + 1))
    done
}

add_selected() {
    local c=$1
    case " $SELECTED " in
        *" $c "*) ;;
        *) SELECTED="${SELECTED:+$SELECTED }$c" ;;
    esac
}

name_to_component() {
    case "$1" in
        1) echo shell ;;
        2) echo git ;;
        3) echo ghostty ;;
        4) echo helix ;;
        5) echo yazi ;;
        6) echo tmux ;;
        7) echo tools ;;
        8) echo desktop ;;
        9) echo commands ;;
        10) echo server ;;
        11) echo harnesser ;;
        shell|git|ghostty|helix|yazi|tmux|tools|desktop|commands|server|harnesser) echo "$1" ;;
        *) return 1 ;;
    esac
}

parse_selection() {
    local raw=$1 token name
    for token in $(printf '%s' "$raw" | tr ',' ' '); do
        case "$token" in
            all|ALL) for name in $ALL_COMPONENTS; do add_selected "$name"; done ;;
            core|CORE) for name in $CORE_COMPONENTS; do add_selected "$name"; done ;;
            *)
                name=$(name_to_component "$token") || {
                    warn "unknown component: $token"
                    return 1
                }
                add_selected "$name"
                ;;
        esac
    done
    [ -n "$SELECTED" ] || { warn "no components selected"; return 1; }
    return 0
}

remove_selected() {
    local raw=$1 token name
    for token in $(printf '%s' "$raw" | tr ',' ' '); do
        name=$(name_to_component "$token") || { warn "unknown component to skip: $token"; exit 1; }
        local kept=""
        for c in $SELECTED; do
            [ "$c" = "$name" ] || kept="${kept:+$kept }$c"
        done
        SELECTED=$kept
    done
}

is_selected() {
    case " $SELECTED " in *" $1 "*) return 0 ;; *) return 1 ;; esac
}

ask_yes_no() {
    local prompt=$1 def=${2:-n} ans
    if [ -n "$NO_INSTALL" ]; then
        printf '%s -> no (--no-install)\n' "$prompt"
        return 1
    fi
    if [ "$DRY_RUN" = 1 ]; then
        printf '%s -> skipped (--dry-run)\n' "$prompt"
        return 1
    fi
    if [ "$ASSUME_YES" = 1 ]; then
        printf '%s -> yes (--yes)\n' "$prompt"
        return 0
    fi
    if [ ! -t 0 ]; then
        printf '%s -> no (non-interactive; use --yes to accept)\n' "$prompt"
        return 1
    fi
    while :; do
        if [ "$def" = y ]; then
            printf '%s [Y/n] ' "$prompt"
        else
            printf '%s [y/N] ' "$prompt"
        fi
        if ! IFS= read -r ans; then
            printf '\n'
            ans=$def
        fi
        ans=${ans:-$def}
        case "$ans" in
            y|Y|yes|YES) return 0 ;;
            n|N|no|NO) return 1 ;;
            *) printf 'Please answer y or n.\n' ;;
        esac
    done
}

prompt_value() {
    local label=$1 def=${2:-} ans
    if ! [ -t 0 ]; then
        printf '%s\n' "$def"
        return 0
    fi
    if [ -n "$def" ]; then
        printf '%s [%s]: ' "$label" "$def" >&2
    else
        printf '%s: ' "$label" >&2
    fi
    if ! IFS= read -r ans; then
        printf '\n' >&2
        ans=$def
    fi
    printf '%s\n' "${ans:-$def}"
}

shell_quote() {
    printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

backup_path() {
    local dest=$1
    [ -e "$dest" ] || [ -L "$dest" ] || return 0
    local bak="${dest}.bak" n=1
    while [ -e "$bak" ] || [ -L "$bak" ]; do
        bak="${dest}.bak.$n"
        n=$((n + 1))
    done
    if [ "$DRY_RUN" = 1 ]; then
        printf 'would backup %s -> %s\n' "$dest" "$bak"
    else
        mv "$dest" "$bak"
        printf 'backup %s -> %s\n' "$dest" "$bak"
    fi
}

copy_item() {
    local src=$1 dest=$2
    [ -e "$src" ] || [ -L "$src" ] || { warn "missing source: $src"; return 1; }
    if [ -L "$dest" ]; then
        if [ "$DRY_RUN" = 1 ]; then
            printf 'would replace symlink %s with a copy of %s\n' "$dest" "$src"
            return 0
        fi
        rm -f -- "$dest"
    fi
    if [ -f "$src" ]; then
        if [ -f "$dest" ] && [ ! -L "$dest" ] && cmp -s "$src" "$dest"; then
            printf 'ok     %s\n' "$dest"
            return 0
        fi
        if [ "$DRY_RUN" = 1 ]; then
            printf 'would copy %s -> %s\n' "$src" "$dest"
            return 0
        fi
        mkdir -p "$(dirname -- "$dest")" || return 1
        if [ -e "$dest" ]; then
            backup_path "$dest"
        fi
        cp -p -- "$src" "$dest" || return 1
        printf 'copy   %s -> %s\n' "$src" "$dest"
        return 0
    fi
    if [ -d "$src" ]; then
        if [ -d "$dest" ] && [ ! -L "$dest" ] && diff -rq "$src" "$dest" >/dev/null 2>&1; then
            printf 'ok     %s\n' "$dest"
            return 0
        fi
        if [ "$DRY_RUN" = 1 ]; then
            printf 'would copy %s -> %s\n' "$src" "$dest"
            return 0
        fi
        mkdir -p "$(dirname -- "$dest")" || return 1
        if [ -e "$dest" ]; then
            backup_path "$dest"
        fi
        cp -a -- "$src" "$dest" || return 1
        printf 'copy   %s -> %s\n' "$src" "$dest"
        return 0
    fi
    warn "unsupported source: $src"
    return 1
}

write_generated() {
    local dest=$1 src=$2
    if [ "$DRY_RUN" = 1 ]; then
        printf 'would write %s\n' "$dest"
        return 0
    fi
    mkdir -p "$(dirname -- "$dest")"
    if [ -f "$dest" ] && [ ! -L "$dest" ] && cmp -s "$src" "$dest"; then
        rm -f -- "$src"
        printf 'ok     %s\n' "$dest"
        return 0
    fi
    if [ -L "$dest" ]; then
        rm -f -- "$dest"
    elif [ -e "$dest" ]; then
        backup_path "$dest"
    fi
    mv -- "$src" "$dest"
    chmod 644 "$dest" 2>/dev/null || true
    printf 'write  %s\n' "$dest"
}

have() { command -v "$1" >/dev/null 2>&1; }

run_cmd() {
    if [ "$DRY_RUN" = 1 ]; then
        printf 'would run:'; printf ' %s' "$@"; printf '\n'
        return 0
    fi
    "$@"
}

run_pkg() {
    if [ "$DRY_RUN" = 1 ]; then
        printf 'would run:'; printf ' %s' "$@"; printf '\n'
        return 0
    fi
    if [ "$(id -u)" -eq 0 ]; then
        "$@"
    elif have sudo; then
        sudo "$@"
    else
        warn "need root (or sudo) to run: $*"
        return 1
    fi
}

detect_pm() {
    if have brew; then echo brew; return; fi
    if have apt-get; then echo apt; return; fi
    if have dnf; then echo dnf; return; fi
    if have pacman; then echo pacman; return; fi
    echo ""
}

pkg_name() {
    local pm=$1 cmd=$2
    case "$pm:$cmd" in
        apt:fd) echo fd-find ;;
        apt:rg) echo ripgrep ;;
        apt:bat) echo bat ;;
        apt:tldr) echo tealdeer ;;
        apt:delta) echo git-delta ;;
        apt:hx) echo helix ;;
        apt:yazi|apt:ya) echo yazi ;;
        apt:python3) echo python3 ;;
        brew:rg) echo ripgrep ;;
        brew:fd) echo fd ;;
        brew:bat) echo bat ;;
        brew:tldr) echo tealdeer ;;
        brew:delta) echo git-delta ;;
        brew:hx) echo helix ;;
        brew:ya) echo yazi ;;
        brew:python3) echo python ;;
        brew:ghostty) echo ghostty ;;
        dnf:hx|pacman:hx) echo helix ;;
        dnf:ya|pacman:ya) echo yazi ;;
        dnf:rg|pacman:rg) echo ripgrep ;;
        dnf:tldr|pacman:tldr) echo tealdeer ;;
        dnf:delta|pacman:delta) echo git-delta ;;
        pacman:fd) echo fd ;;
        pacman:bat) echo bat ;;
        pacman:python3) echo python ;;
        *) echo "$cmd" ;;
    esac
}

pkg_available() {
    local pm=$1 pkg=$2
    case "$pm" in
        apt) apt-cache show "$pkg" >/dev/null 2>&1 ;;
        *) return 0 ;;
    esac
}

install_missing_group() {
    local label=$1 cmds=$2 pm pkg pkgs="" missing="" casks="" manual="" c
    pm=$(detect_pm)
    for c in $cmds; do
        have "$c" && continue
        missing="${missing:+$missing }$c"
    done
    [ -n "$missing" ] || return 0
    printf '\nMissing %s commands: %s\n' "$label" "$missing"
    if [ -z "$pm" ]; then
        printf 'No supported package manager (brew/apt/dnf/pacman) found; install them manually.\n'
        return 0
    fi
    for c in $missing; do
        pkg=$(pkg_name "$pm" "$c")
        if [ "$pm" = brew ] && [ "$c" = ghostty ]; then
            case " $casks " in *" ghostty "*) ;; *) casks="${casks:+$casks }ghostty" ;; esac
            continue
        fi
        if ! pkg_available "$pm" "$pkg"; then
            manual="${manual:+$manual }$c($pkg)"
            continue
        fi
        case " $pkgs " in *" $pkg "*) ;; *) pkgs="${pkgs:+$pkgs }$pkg" ;; esac
    done
    if [ -n "$manual" ]; then
        printf 'No %s package for: %s — install them manually (e.g. from the project releases).\n' "$pm" "$manual"
    fi
    if [ -z "$pkgs" ] && [ -z "$casks" ]; then
        return 0
    fi
    local what="${pkgs}${casks:+ cask: $casks}"
    if ! ask_yes_no "Install missing $label packages with $pm? ($what)" n; then
        printf 'Skipped %s package install.\n' "$label"
        return 0
    fi
    case "$pm" in
        brew)
            # shellcheck disable=SC2086
            [ -n "$pkgs" ] && run_cmd brew install $pkgs
            if [ -n "$casks" ]; then
                for c in $casks; do run_cmd brew install --cask "$c"; done
            fi ;;
        apt)
            run_pkg apt-get update || true
            # shellcheck disable=SC2086
            run_pkg apt-get install -y $pkgs ;;
        dnf)
            # shellcheck disable=SC2086
            run_pkg dnf install -y $pkgs ;;
        pacman)
            # shellcheck disable=SC2086
            run_pkg pacman -S --needed --noconfirm $pkgs ;;
    esac
    if [ "$pm" = apt ] && [ "$DRY_RUN" = 0 ]; then
        if ! have fd && have fdfind; then
            mkdir -p "$TARGET_HOME/.local/bin"
            ln -sfn "$(command -v fdfind)" "$TARGET_HOME/.local/bin/fd"
        fi
        if ! have bat && have batcat; then
            mkdir -p "$TARGET_HOME/.local/bin"
            ln -sfn "$(command -v batcat)" "$TARGET_HOME/.local/bin/bat"
        fi
    fi
}

install_oh_my_zsh() {
    [ -d "$TARGET_HOME/.oh-my-zsh" ] && return 0
    if ! have git; then
        warn "git is not installed; skipping oh-my-zsh (shell will fall back to plain zsh)"
        return 0
    fi
    if ! ask_yes_no "Install oh-my-zsh and the zsh plugins into $TARGET_HOME/.oh-my-zsh?" y; then
        warn "Skipped oh-my-zsh; .zshrc falls back to plain zsh until you install it."
        return 0
    fi
    run_cmd mkdir -p "$TARGET_HOME"
    run_cmd git clone --depth 1 https://github.com/ohmyzsh/ohmyzsh.git "$TARGET_HOME/.oh-my-zsh" || return 1
    for spec in \
        "zsh-autosuggestions https://github.com/zsh-users/zsh-autosuggestions" \
        "zsh-syntax-highlighting https://github.com/zsh-users/zsh-syntax-highlighting" \
        "zsh-completions https://github.com/zsh-users/zsh-completions" \
        "fzf-tab https://github.com/Aloxaf/fzf-tab"; do
        # shellcheck disable=SC2086
        set -- $spec
        local dir="$TARGET_HOME/.oh-my-zsh/custom/plugins/$1"
        [ -d "$dir" ] && continue
        run_cmd mkdir -p "$(dirname "$dir")"
        run_cmd git clone --depth 1 "$2" "$dir" || warn "could not clone $1"
    done
}

configure_git_local() {
    local file="$TARGET_HOME/.gitconfig.local" name email
    [ -f "$file" ] && return 0
    [ -n "$NO_INSTALL" ] && return 0
    [ "$DRY_RUN" = 1 ] && return 0
    if ! ask_yes_no "Create $file with your Git name/email? [y/N]" n; then
        return 0
    fi
    name=${GIT_NAME:-}
    email=${GIT_EMAIL:-}
    if [ -t 0 ]; then
        [ -n "$name" ] || name=$(prompt_value "Git user.name" "$(git config --global user.name 2>/dev/null || true)")
        [ -n "$email" ] || email=$(prompt_value "Git user.email" "$(git config --global user.email 2>/dev/null || true)")
    fi
    if [ -z "$name" ] && [ -z "$email" ]; then
        warn "No Git name/email given; skipped writing $file"
        return 0
    fi
    {
        printf '# Local Git identity (not tracked).\n'
        if [ -n "$name" ]; then printf '[user]\n\tname = %s\n' "$name"; fi
        if [ -n "$email" ]; then
            [ -n "$name" ] || printf '[user]\n'
            printf '\temail = %s\n' "$email"
        fi
    } > "$file"
    printf 'write  %s\n' "$file"
}

configure_server_env() {
    local dir="$TARGET_HOME/.config/dotfiles" file="$TARGET_HOME/.config/dotfiles/server.env"
    local host repos overleaf gh_user gitea_api gitea_org gitea_ssh
    if [ -f "$file" ]; then
        printf 'ok     %s\n' "$file"
        return 0
    fi
    [ -n "$NO_INSTALL" ] && return 0
    [ "$DRY_RUN" = 1 ] && return 0
    if ! ask_yes_no "Create $file to configure server aliases/commands now?" n; then
        printf 'Skipped; copy modules/server/server.env.example to %s and edit it later.\n' "$file"
        return 0
    fi
    host=$(prompt_value "SERVER_HOST (SSH alias, e.g. server)" "")
    repos=$(prompt_value "SERVER_REPOS (folder containing companion repos)" "$HOME/projects")
    overleaf=$(prompt_value "OVERLEAF_URL (optional)" "")
    gh_user=$(prompt_value "GITHUB_USER" "")
    gitea_api=$(prompt_value "GITEA_API (e.g. https://git.example/api/v1)" "")
    gitea_org=$(prompt_value "GITEA_ORG" "")
    gitea_ssh=$(prompt_value "GITEA_SSH (e.g. ssh://git@git.example:2222/lab)" "")
    mkdir -p "$dir"
    {
        printf '# Local server/personal settings (not tracked).\n'
        printf 'SERVER_HOST=%s\n' "$(shell_quote "$host")"
        printf 'SERVER_REPOS=%s\n' "$(shell_quote "$repos")"
        [ -n "$repos" ] && printf 'ML_WORKSPACE_REPO=%s\n' "$(shell_quote "$repos/ml-workspace")"
        [ -n "$repos" ] && printf 'PYTOOLS_DIR=%s\n' "$(shell_quote "$repos/pytools")"
        printf 'OVERLEAF_URL=%s\n' "$(shell_quote "$overleaf")"
        printf 'GITHUB_USER=%s\n' "$(shell_quote "$gh_user")"
        printf 'GITEA_API=%s\n' "$(shell_quote "$gitea_api")"
        printf 'GITEA_ORG=%s\n' "$(shell_quote "$gitea_org")"
        printf 'GITEA_SSH=%s\n' "$(shell_quote "$gitea_ssh")"
    } > "$file"
    chmod 600 "$file" 2>/dev/null || true
    printf 'write  %s\n' "$file"
}

install_component_shell() {
    copy_item "$REPO/modules/shell/zshrc" "$TARGET_HOME/.zshrc"
    copy_item "$REPO/modules/shell/zshenv" "$TARGET_HOME/.zshenv"
    copy_item "$REPO/modules/shell/zshaliases" "$TARGET_HOME/.zshaliases"
    copy_item "$REPO/modules/shell/zshfns" "$TARGET_HOME/.zshfns"
    copy_item "$REPO/modules/shell/zshtips" "$TARGET_HOME/.zshtips"
    copy_item "$REPO/modules/shell/starship.toml" "$TARGET_HOME/.config/starship.toml"
    if [ -z "$NO_INSTALL" ]; then
        install_oh_my_zsh
    fi
}

install_component_git() {
    copy_item "$REPO/modules/git/gitconfig" "$TARGET_HOME/.gitconfig"
    configure_git_local
}

install_component_ghostty() {
    copy_item "$REPO/modules/ghostty/config.ghostty" "$TARGET_HOME/.config/ghostty/config.ghostty"
    copy_item "$REPO/modules/ghostty/ghostty.css" "$TARGET_HOME/.config/ghostty/ghostty.css"
}

install_component_helix() {
    copy_item "$REPO/modules/helix/config.toml" "$TARGET_HOME/.config/helix/config.toml"
    copy_item "$REPO/modules/helix/languages.toml" "$TARGET_HOME/.config/helix/languages.toml"
    copy_item "$REPO/modules/helix/keys.txt" "$TARGET_HOME/.config/helix/keys.txt"
    copy_item "$REPO/modules/helix/themes" "$TARGET_HOME/.config/helix/themes"
    copy_item "$REPO/shared/ignore" "$TARGET_HOME/.ignore"
}

install_component_yazi() {
    for f in yazi.toml keymap.toml init.lua package.toml helix-window.sh helix-workspace.sh; do
        copy_item "$REPO/modules/yazi/$f" "$TARGET_HOME/.config/yazi/$f"
    done
    copy_item "$REPO/shared/ignore" "$TARGET_HOME/.ignore"
    for p in live-search hide-junk recent; do
        copy_item "$REPO/modules/yazi/plugins/$p.yazi" "$TARGET_HOME/.config/yazi/plugins/$p.yazi"
    done
    if [ "$NO_INSTALL" = 1 ] || [ "$DRY_RUN" = 1 ]; then
        return 0
    fi
    if have ya && have python3; then
        if ask_yes_no "Install pinned Yazi plugins and generate themes now?" y; then
            if [ "$TARGET_HOME" = "$HOME" ]; then
                (cd "$TARGET_HOME/.config/yazi" && ya pkg install) || warn "ya pkg install failed"
                python3 "$REPO/modules/yazi/themes.py" "$TARGET_HOME/.config/yazi" || warn "Yazi theme generation failed"
            else
                (cd "$TARGET_HOME/.config/yazi" && HOME="$TARGET_HOME" ya pkg install) || warn "ya pkg install failed"
                python3 "$REPO/modules/yazi/themes.py" "$TARGET_HOME/.config/yazi" || warn "Yazi theme generation failed"
            fi
        fi
    else
        warn "yazi/ya/python3 not all on PATH; skipped Yazi plugins/themes (copy ~/.config/yazi files still done)"
    fi
}

install_component_tmux() {
    copy_item "$REPO/modules/tmux/tmux.conf" "$TARGET_HOME/.config/tmux/tmux.conf"
    copy_item "$REPO/modules/tmux/help.txt" "$TARGET_HOME/.config/tmux/help.txt"
    copy_item "$REPO/modules/tmux/hx-session.sh" "$TARGET_HOME/.local/bin/hx-session"
    copy_item "$REPO/modules/tmux/hx-tests.sh" "$TARGET_HOME/.local/bin/hx-tests"
}

install_component_tools() {
    copy_item "$REPO/modules/tools/atuin/config.toml" "$TARGET_HOME/.config/atuin/config.toml"
    copy_item "$REPO/modules/tools/btop/btop.conf" "$TARGET_HOME/.config/btop/btop.conf"
    copy_item "$REPO/modules/tools/htop/htoprc" "$TARGET_HOME/.config/htop/htoprc"
    copy_item "$REPO/modules/tools/glow/glow.yml" "$TARGET_HOME/.config/glow/glow.yml"
    copy_item "$REPO/modules/tools/opencode/cli.json" "$TARGET_HOME/.config/opencode/cli.json"
}

install_component_desktop() {
    copy_item "$REPO/modules/desktop/mimeapps.list" "$TARGET_HOME/.config/mimeapps.list"
    copy_item "$REPO/modules/desktop/tiling-assistant/layouts.json" "$TARGET_HOME/.config/tiling-assistant/layouts.json"
    if [ "$DRY_RUN" = 1 ]; then
        printf 'would write %s from gtk-3.0/bookmarks.in\n' "$TARGET_HOME/.config/gtk-3.0/bookmarks"
    else
        tmp=$(mktemp "${TMPDIR:-/tmp}/dotfiles-bookmarks.XXXXXX")
        sed "s|@HOME@|$TARGET_HOME|g" "$REPO/modules/desktop/gtk-3.0/bookmarks.in" > "$tmp"
        if is_selected server && [ -n "${SERVER_HOST:-}" ]; then
            printf 'sftp://%s/srv/config/harness/work harness work\n' "$SERVER_HOST" >> "$tmp"
        fi
        write_generated "$TARGET_HOME/.config/gtk-3.0/bookmarks" "$tmp"
    fi
    if [ "$(uname -s)" = Linux ]; then
        if have ghostty && have zsh; then
            apps=${XDG_DATA_HOME:-$TARGET_HOME/.local/share}/applications
            icons=${XDG_DATA_HOME:-$TARGET_HOME/.local/share}/icons/hicolor
            for old in "$apps/yazi.desktop" "$icons/256x256/apps/yazi.png"; do
                if [ -L "$old" ]; then
                    if [ "$DRY_RUN" = 1 ]; then
                        printf 'would remove %s\n' "$old"
                    else
                        rm -f -- "$old"
                    fi
                elif [ -e "$old" ]; then
                    backup_path "$old"
                fi
            done
            copy_item "$REPO/modules/desktop/linux/helixyazi.desktop" "$apps/helixyazi.desktop"
            copy_item "$REPO/modules/desktop/linux/helixyazi.png" "$icons/256x256/apps/helixyazi.png"
            if [ "$DRY_RUN" = 0 ]; then
                have update-desktop-database && update-desktop-database "$apps" >/dev/null 2>&1 || true
                have gtk-update-icon-cache && gtk-update-icon-cache -qft "$icons" >/dev/null 2>&1 || true
            fi
        fi
    elif [ "$(uname -s)" = Darwin ]; then
        app="$TARGET_HOME/Applications/helixyazi.app"
        run_cmd mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
        copy_item "$REPO/modules/desktop/macos/Info.plist" "$app/Contents/Info.plist"
        copy_item "$REPO/modules/desktop/macos/helixyazi" "$app/Contents/MacOS/helixyazi"
        run_cmd chmod +x "$app/Contents/MacOS/helixyazi"
        copy_item "$REPO/modules/desktop/macos/helixyazi.icns" "$app/Contents/Resources/helixyazi.icns"
        run_cmd touch "$app"
    fi
}

copy_dir_files() {
    local dir=$1 destdir=$2 f
    [ -d "$dir" ] || return 0
    for f in "$dir"/*; do
        [ -f "$f" ] || continue
        copy_item "$f" "$destdir/$(basename "$f")"
    done
}

install_component_commands() {
    copy_dir_files "$REPO/modules/commands/bin" "$TARGET_HOME/.local/bin"
}

install_component_server() {
    copy_item "$REPO/modules/server/server.zsh" "$TARGET_HOME/.zshaliases.server"
    configure_server_env
}

install_component_harnesser() {
    copy_item "$REPO/modules/harnesser/profiles" "$TARGET_HOME/.config/harnesser/profiles"
}

install_editor_tools() {
    if is_selected helix || is_selected yazi; then
        if [ "$NO_INSTALL" = 1 ]; then
            return 0
        fi
        if ask_yes_no "Download Helix debuggers/language servers/formatters with tools.sh?" n; then
            "$REPO/scripts/tools.sh" || warn "tools.sh reported an error"
        fi
    fi
}

# --- parse arguments -------------------------------------------------------
while [ $# -gt 0 ]; do
    case "$1" in
        --all) SELECTION="all"; shift ;;
        --core) SELECTION="core"; shift ;;
        --components|--only)
            [ $# -ge 2 ] || die "$1 needs a component list"
            SELECTION="${SELECTION:+$SELECTION,}$2"; shift 2 ;;
        --components=*|--only=*)
            SELECTION="${SELECTION:+$SELECTION,}${1#*=}"; shift ;;
        --skip)
            [ $# -ge 2 ] || die "--skip needs a component list"
            SKIP="${SKIP:+$SKIP,}$2"; shift 2 ;;
        --skip=*)
            SKIP="${SKIP:+$SKIP,}${1#*=}"; shift ;;
        --list) list_components; exit 0 ;;
        --yes|-y) ASSUME_YES=1; shift ;;
        --no-install|--copy-only) NO_INSTALL=1; shift ;;
        --dry-run|-n) DRY_RUN=1; shift ;;
        --help|-h) usage; exit 0 ;;
        *) die "unknown option: $1 (try --help)" ;;
    esac
done

# --- choose components -----------------------------------------------------
if [ -z "$SELECTION" ]; then
    if [ -t 0 ]; then
        echo
        list_components
        echo "  all        install every component"
        echo "  core       $CORE_COMPONENTS"
        echo
        while :; do
            printf 'Select components (numbers/names, e.g. 1 3 5; blank = core): '
            if ! IFS= read -r ans; then ans=""; fi
            if [ -z "$ans" ]; then ans="core"; fi
            SELECTED=""
            if parse_selection "$ans"; then break; fi
        done
    else
        SELECTED=""
        parse_selection "core" || die "no components selected"
    fi
else
    SELECTED=""
    parse_selection "$SELECTION" || exit 1
fi

if [ -n "$SKIP" ]; then
    remove_selected "$SKIP"
fi
if [ -z "$SELECTED" ]; then
    die "no components selected after --skip"
fi
if is_selected server && ! is_selected shell; then
    warn "server aliases require the shell component; adding shell"
    add_selected shell
fi
if is_selected server && ! is_selected commands; then
    warn "server commands live in the commands component; adding commands"
    add_selected commands
fi

say "Selected components: $SELECTED"
if [ -r "$TARGET_HOME/.config/dotfiles/server.env" ]; then
    # shellcheck disable=SC1090
    . "$TARGET_HOME/.config/dotfiles/server.env"
fi
if [ "$DRY_RUN" = 1 ]; then say "Dry run: no files will be changed"; fi

# --- optional dependency installation (always prompted) --------------------
if [ -n "$NO_INSTALL" ]; then
    say "Skipping dependency/tool installation (--no-install)"
else
    if is_selected shell || is_selected tools; then
        install_missing_group "shell/CLI" "zsh git fzf rg fd bat zoxide starship atuin direnv btop htop eza duf ncdu tldr delta lazygit"
    fi
    if is_selected ghostty; then
        if [ "$(uname -s)" = Darwin ]; then
            install_missing_group "terminal" "ghostty"
        elif ! have ghostty; then
            warn "Ghostty is not installed on Linux; install it from https://ghostty.org/docs/install"
        fi
    fi
    if is_selected helix || is_selected yazi || is_selected tmux; then
        install_missing_group "editor/terminal" "hx yazi ya glow tmux python3"
    fi
fi

# --- copy configs ----------------------------------------------------------
say "Installing configs into $TARGET_HOME"
for c in $SELECTED; do
    printf -- '--- %s ---\n' "$c"
    "install_component_$c"
done

# --- optional extra editor tools ------------------------------------------
install_editor_tools

if [ "$DRY_RUN" = 1 ]; then
    say "Dry run complete; nothing changed."
else
    say "Done. Open a new shell; restart Helix/Yazi/tmux or reload their configs."
fi
