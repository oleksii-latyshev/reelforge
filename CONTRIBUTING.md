# Contributing

Workflow for humans and AI agents alike. Requires an authenticated GitHub CLI (`gh`).

## 1. The loop

```text
issue → linked branch → commits → PR (Closes #N) → checks green → squash merge → branch deleted
```

1. **No issue, no branch.** Work that is not described cannot be reviewed against intent.
2. **Branches come from `gh issue develop`**, so GitHub links the issue and the branch.
3. **One PR per issue.** Scope grows → open a follow-up issue instead of widening the PR.
4. **Squash merge only.** `main` gets one commit per issue, titled by the PR.

## 2. Commands

```bash
gh issue create --template task.yml
gh issue develop 42 --checkout --base main
gh pr create --base main --fill --draft
gh pr ready
gh pr merge --squash --delete-branch
```

Agents write the issue body to a file and pass `--body-file`, plus `--label` and `--milestone`.
Before merging, `gh pr view --json mergeStateStatus` must read `CLEAN`.

## 3. Labels and milestones

Every issue gets one `type:`, one `area:`, one `priority:`, one `size:` label and a milestone. The
set is code: `scripts/repo-taxonomy.ts`, applied with `bun run repo:taxonomy` (safe to re-run).
Change labels there, never in the web UI.

| Axis | Values |
| --- | --- |
| `type:` | `feat` · `fix` · `perf` · `refactor` · `chore` · `docs` · `test` |
| `area:` | `pipeline` · `providers` · `api` · `web` · `landing` · `ci` · `docs` |
| `priority:` | `p0` breaks a promise the product makes · `p1` next · `p2` wanted · `p3` nice to have |
| `size:` | `xs` under an hour · `s` one session · `m` two or three · `l` four or more · `xl` split first |
| Milestone | One per roadmap stage: `Stage 0 — Foundations` … `Stage 14 — Integrations` ([roadmap](docs/product/roadmap.md)); `Architecture` for moving code onto [`CODE_REQUIREMENTS.md`](CODE_REQUIREMENTS.md) |

`area:` follows the code: `pipeline` (steps, model manager, resume), `providers` (local and cloud
adapters), `api` (FastAPI, queue, worker), `web` (apps/web), `landing` (apps/landing), `ci` (tooling),
`docs`.

Status labels, sparingly: `blocked`, `needs-decision`. `docs/product/roadmap.md` keeps the product
view; issues hold the work.

## 4. Issues, commits and PRs

- An issue has four sections: **Goal**, **Acceptance criteria**, **Constraints touched**, **Out of
  scope** (`.github/ISSUE_TEMPLATE/task.yml`). Mark criteria that need a real run on the Mac.
- The issue title is the future squash subject, a
  [Conventional Commit](https://www.conventionalcommits.org/):
  `feat(pipeline): draw keyframes with mflux`. Scope = `area:` without the prefix.
- Commits inside a branch may be untidy; the PR title may not.
- The PR body says **Closes #N**, **What**, **Why** and **Verification**: commands run, measured
  time and memory for pipeline work, and what was checked by hand.
- A change to architecture or a contract updates the relevant doc (and `docs/decisions.md` for a
  settled choice) in the same PR.
- Never merge with red or pending checks.

## 5. CI and `main`

CI (`.github/workflows/ci.yml`) runs on every push and PR to `main`; the Lefthook `pre-commit` hook
runs the same checks locally. CI runs on Linux, so it covers everything except real models, which
are checked by hand on the Mac. Branch protection (required checks, linear history, no force-push)
is turned on when the repository goes public.

## 6. Never commit

Secrets or `.env` files, model weights, `jobs/` output or large media. README examples are added
deliberately, small and compressed.
