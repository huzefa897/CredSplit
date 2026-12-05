# Branches and releases

```
 feature branch ──PR (squash)──▶ main ──"Release: main → prod" PR (merge commit)──▶ prod ──▶ your deploy
                                  ▲                                                  │
                                  └──────────── sync-main: prod merged back ─────────┘
```

- **`main`** is where work lands: branch from it and open PRs against it. It's the repository's default branch, so new PRs and Dependabot's target it. CI runs on every PR and every push to `main`. Nothing deploys it.
- **`prod`** is production. It only moves through the release PR (or a hotfix, below). Connect deployment to it: a host that deploys every `prod` commit once its checks pass, or a deploy workflow triggered by pushes to `prod`.
- **The release PR** (`.github/workflows/release.yml`): after each push to `main`, the `release-pr` job opens "Release: main → prod", or updates the one already open, listing the commits it brings, whether the backend and/or the frontend changed, and any migrations. **Merging it is the release.** Merge with **Create a merge commit**, not squash: a squash gives `prod` a commit `main` doesn't have. Check its migrations first; rolling the code back doesn't undo them.
- **Keeping the two level:** after every push to `prod`, the `sync-main` job merges `prod` into `main` if `main` lacks anything (a squashed release, a hotfix). If they conflict, it opens a "Sync prod into main (conflicts)" PR from a copy of `prod` for you to resolve. It never fails, so it never blocks a deploy waiting on `prod`'s checks.
- **A hotfix** can go straight to `prod` through a PR against it; `sync-main` then brings it into `main`.
- **What counts as a release:** the files. If `main` matches `prod`, no release PR opens and an open one is closed. Its commit list leaves out commits from the last release PR's head and earlier, so work released by a squash isn't listed again.
- PRs and pushes made by the workflows (with `GITHUB_TOKEN`) don't start CI themselves. The release PR shows the CI run from the push to `main`, on the same commit. When `sync-main` moves `main`, it starts CI and `release-pr` for the new head by `workflow_dispatch`, which `GITHUB_TOKEN` may trigger.

## Repository settings it needs

- _General > Default branch_: `main`.
- _Actions > General > Workflow permissions_: **Allow GitHub Actions to create and approve pull requests**, or `release-pr` can't open the PR.
- Branch protection (or a ruleset) on `prod`: require a PR and the CI checks. If `main` is protected too, let GitHub Actions push to it, or `sync-main` falls back to warning you to merge `prod` into `main` by hand.
