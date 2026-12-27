# Shared by the global git hooks (core.hooksPath points at this folder on
# every machine). Sourced, not run.

# The URL of this repo's Gitea copy: a remote named gitea, else any fetch or
# push URL starting with `git config hooks.gitea` (the Gitea address as this
# machine reaches it). Nothing printed: the repo isn't on Gitea.
gitea_url() {
    prefix=$(git config hooks.gitea) || return 1
    url=$(git remote get-url gitea 2>/dev/null) && { echo "$url"; return 0; }
    for r in $(git remote); do
        for u in $(git remote get-url --all "$r" 2>/dev/null) $(git remote get-url --push --all "$r" 2>/dev/null); do
            case "$u" in "$prefix"*) echo "$u"; return 0 ;; esac
        done
    done
    return 1
}

# The branch prefix this repo's branches have in the Gitea copy: the umbrella
# repo (lab/projects) keeps each project as <project>/<branch>, which the
# remote's fetch refspec records (+refs/heads/<project>/*:...). Empty for a
# repo that still has a Gitea repo of its own.
gitea_prefix() {
    for r in gitea $(git remote); do
        spec=$(git config "remote.$r.fetch") || continue
        case "$spec" in
            +refs/heads/*/*:*) spec=${spec#+refs/heads/}; echo "${spec%%\**}"; return 0 ;;
        esac
    done
}

# The full Gitea branch name for a local branch.
gitea_branch() {
    echo "$(gitea_prefix)$1"
}

# The current branch, or nothing (detached HEAD, a rebase in progress).
current_branch() {
    [ -d "$(git rev-parse --git-path rebase-merge)" ] && return 1
    [ -d "$(git rev-parse --git-path rebase-apply)" ] && return 1
    git symbolic-ref -q --short HEAD
}

# Then the repo's own hook of that name, if it has one.
run_local_hook() {
    h="$(git rev-parse --git-common-dir)/hooks/$1"
    shift
    [ -x "$h" ] && exec "$h" "$@"
    exit 0
}
