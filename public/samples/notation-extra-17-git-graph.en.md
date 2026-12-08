---
title: "Git Command Graph & Step Animation (Branching Strategy Examples)"
description: "Advanced & detailed Markdown notation sample: Git Command Graph & Step Animation (Branching Strategy Examples)"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Git Command Graph & Step Animation (Branching Strategy Examples)

Adding the `git-graph` info string attribute to a standard shell code block (e.g. ```` ```sh git-graph ````) renders the DAG and movable branch pointers directly from real `git` commands, with **step-by-step playback and animation** in the player bar below the diagram (while remaining a plain shell code block in other Markdown tools). Separating command groups with blank lines automatically expands them into a multi-panel static storyboard in A4 layouts and print output.

### 17.1 GitHub Flow Example

Keep `main` as the sole long-lived branch, develop and address review feedback on a short-lived feature branch, merge via Pull Request, delete the branch, and tag the release.

```sh git-graph
# Develop and address review feedback on a feature branch
git commit -m "chore: initial release"
git switch -c feature/login
git commit -m "feat: add login form"
git commit -m "fix: review feedback"

# Merge Pull Request into main and tag the release
git switch main
git merge --no-ff feature/login -m "Merge PR #12"
git branch -d feature/login
git tag v1.1.0
```

### 17.2 GitLab Flow (Environment Branches) Example

Integrate features into `main`, then promote releases downstream through environment branches (`pre-production` → `production`) via Fast-forward merges.

```sh git-graph
# Prepare environment branches and merge feature into main
git commit -m "chore: initial setup"
git branch pre-production
git branch production
git switch -c feature/billing
git commit -m "feat: add billing"
git switch main
git merge --no-ff feature/billing -m "Merge feature/billing"
git branch -d feature/billing

# Promote downstream (pre-production -> production) and tag
git switch pre-production
git merge main
git switch production
git merge pre-production
git tag v1.2.0
```

### 17.3 Canary / Official Two-Stage Release Strategy (Shared Skill `branch-strategy`)

Integrate `feature/*` into a disposable `canary` branch for live preview and iteration, clean up trial-and-error commits once finalized, Fast-forward integrate into `main` to preserve a strictly linear history, and release via `release/v*`. Toggle **Orphan** in the card header to compare the cleaned history with the discarded canary iterations.

```sh git-graph
# Integrate feature into canary and iterate during preview
git commit -m "chore: base on main"
git switch -c canary
git switch -c feature/search
git commit -m "feat: search prototype"
git switch canary
git merge feature/search
git branch -d feature/search
git commit -m "fix: tweak UI on canary"
git commit -m "wip: experimental tweak"

# After canary verification, squash iterations into clean logical commits
git reset --soft main
git commit -m "feat: search (cleaned history)"

# Fast-forward integrate into main and publish via release branch
git switch main
git merge --ff-only canary
git branch -d canary
git switch -c release/v1.3.0
git commit -m "chore(release): v1.3.0"
git switch main
git merge --ff-only release/v1.3.0
git branch -d release/v1.3.0
git tag v1.3.0
```
