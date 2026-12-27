---
name: repo-onboard
description: Map an unfamiliar repository before changing it. Use when starting in a new or undocumentated repo, after cloning, when asked to "onboard", "explain this codebase", "where do I start", or before planning work in code you have not read.
---

# Repo Onboard

Produce a short brief a builder can start from. Read only; change nothing.

## Read, in this order

1. `README*`, `AGENTS.md`, `CONTRIBUTING*`.
2. Manifests, to get stack and versions: `package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `pom.xml`, `Gemfile`, `composer.json`.
3. Task runner: `Makefile`, `justfile`, `Taskfile*`, `scripts/`, manifest `scripts`.
4. CI: `.github/workflows/`, `.gitlab-ci.yml`, `Jenkinsfile`, `circle.yml`.
5. Runtime: `Dockerfile*`, `docker-compose*.yml`, `Procfile`, deploy config (`netlify.toml`, `fly.toml`, `vercel.json`, `k8s/`).
6. Config: `.env.example` or `.env.sample` only. Never open `.env`, credentials, keys.
7. Entry points and structure: top-level dirs, main files, routes/commands, test layout.
8. Tests and fixtures: how they run, what they cover, what they mock.

## Brief format

- **Purpose**: one sentence.
- **Stack**: language, framework, versions, package manager.
- **Commands**: install, run/dev, test, lint, build, deploy. Copy exact commands; quote them.
- **Architecture**: 5 lines max; the boundaries that matter.
- **Data**: stores, migrations, external services, where config lives.
- **Conventions**: naming, layout, error handling, commit style.
- **Landmines**: missing pieces, dead code, TODOs, undocumented steps, failing tests.

## Rules

- Cite paths for every claim.
- Mark each command `verified` or `unverified`. Run nothing that writes, installs, or reaches the network unless asked.
- Do not invent architecture from names; open the files.
- If `AGENTS.md` is missing, offer a draft; do not write it unasked.
- Done when the brief answers: how to run it, how to test it, where code goes, what will bite.
