# Reelforge agent guide

This file is the only agent instruction file: Claude Code, Codex and other agents load it directly.
There is deliberately no `CLAUDE.md`; while one exists, Claude Code reads it instead of this file.

## Status

The pipeline, the job queue, the graph engine, the web app, its workflow editor and the agents
(stages 0–8 and 10–12) work end to end; stage 9 is in progress and stage 13 is not started.
`docs/product/roadmap.md` lists the stages. Until a part is built, its document is the
specification: build what it says, and change the document (and `docs/decisions.md` for a settled
choice) in the same change when the plan changes.

The code is moving onto the layered architecture in `CODE_REQUIREMENTS.md` (milestone
*Architecture*). The Python API and the landing page are fully on it. In the web app, code outside
the new layers is legacy: it only shrinks, and new code never goes there.

## Where to look

`docs/README.md` maps every question to the file and section that answers it. Read only that
section (`grep -n '^#' <file>`, then that range); never read the docs end to end "for context".

| Question | Source |
| --- | --- |
| How code is written (normative) | `CODE_REQUIREMENTS.md` |
| Web / Effect / Python / landing / tests | `docs/engineering/FRONTEND.md`, `EFFECT.md`, `BACKEND.md`, `LANDING.md`, `TESTING.md` |
| What is built and what comes next | `docs/product/roadmap.md` |
| System shape, HTTP and SSE API, pipeline, providers | `docs/architecture/` |
| How a web feature flows | the feature's `flow.md` |

The reference implementation of every pattern is the pilot slice (built in the first migration
step; until it lands, the engineering docs are the specification): `apps/web/src/features/saved-workflows`,
`apps/web/src/core/api`, `apps/web/src/core/runtime`, `apps/api/reelforge/modules/saved_workflows`,
`apps/api/reelforge/core`. Copy its shape.

## Product invariants

- **$0 by default.** Every node has a local provider and it is the default; every template runs
  for $0. A cloud provider runs only when the user picked it and set its key. Never make one a
  default, never rely on trial credits, never call a cloud API from CI or tests.
- **One heavy model in memory at a time.** Steps load their model, process every scene and unload;
  never load two models at once (`docs/architecture/pipeline.md`).
- **Resumable.** A step writes outputs atomically and records time and peak memory; finished steps
  are skipped on restart.
- **Honest status.** A provider is "Verified live" only if it really ran; fixture-tested adapters
  are "Ready to connect". Numbers in docs come from measurements, never from vendor claims.

## Working in the code

- Everything is English. Code is self-describing with no comments or docstrings; SOLID, KISS, DRY
  of knowledge (CODE_REQUIREMENTS › Principles). Every web feature has a `flow.md` sequence diagram.
- Web: layers `app → screens → features → core → shared`, features never import each other, side
  effects are Effects, state is atoms, errors are tagged values, functions use `function`, types use
  `type`, files are `kebab-case`. Basic controls come from `src/shared/ui/` on Base UI + Tailwind
  (`ui-component` skill); no `.css` besides `src/app/styles.css`.
- Python: one package per module under `reelforge/modules/`, layered `domain · ports · service ·
  infra · routes · errors · contracts`; routes thin; `ApiError` is the only error body over HTTP. After changing a
  `contracts.py` model run `bun run bindings` and commit the regenerated
  `apps/web/src/core/api/bindings` with it.
- Landing: layers `pages → app → sections → core → shared`, Tailwind only, no Effect.
- Bun is the package manager (`bun install`, `bun run <task>`); Turborepo runs tasks across
  workspaces; Python uses `uv` with one workspace at the root.
- Apple-Silicon-only libraries (MLX, mflux, mlx-audio, mlx-whisper) are imported only in
  `modules/providers/infra/local` modules and in standalone uv scripts under `apps/api/scripts/` (own inline
  dependencies); CI runs on Linux and must never import them.
- **Look things up instead of guessing.** Effect 4, FastAPI, MLX, mflux, Ollama, fal, Replicate,
  ElevenLabs, Turborepo, Astro and Bun APIs change between versions: read the installed package's
  docs or the official API reference before using an API not yet used in this repository (`effect`
  skill for Effect).
- Task recipes live in `.agents/skills/` (`task`, `feature`, `ui-component`, `effect`, `writing`,
  `dod`); use the one that matches.

## Rules and what enforces them

Rules a tool enforces need no rereading: run the tool and follow its error message. Judgment is
needed only for the rows marked *review*, which the `dod` skill checks. When the same mistake is
corrected twice, add a tool check for it and a row here.

| Rule | Enforced by |
| --- | --- |
| Layers go down; features and sections never import each other; public `index.ts` only | Biome `noRestrictedImports` (`bun run check`) |
| No import cycles, `any`, enums, default exports, non-null `!`, floating promises, nested ternaries; `function` declarations, `type` over `interface`, `kebab-case` files, exhaustive `switch` | Biome and its Grit plugins (`bun run check`) |
| No `async`/`try`/`Effect.run*` in web layers outside `app/` and tests | Biome plugins `no-promise-control-flow`, `no-effect-run` |
| No comments or docstrings; `flow.md` per web feature; one stylesheet per app, no `<style>`; command atoms declare a lifetime; Python modules under 300 lines | `bun run check:conventions` |
| No unused files, exports or dependencies | `bun run check:knip` |
| Python lint, format, complexity and strict types | Ruff and mypy (`bun run lint`, `bun run check-types`) |
| All of the above and the tests before commit | Lefthook `pre-commit` |
| Everything above, the build and the landing Lighthouse budget on every PR | CI |
| Web user flows keep working | Playwright (`bun run test:e2e`, in `verify` and CI) |
| Errors typed end to end, `ApiError` only over HTTP, no swallowed exception, no `throw` | *review* (`dod`) |
| Invariants above, docs in sync, `flow.md` matches the flow, no secrets | *review* (`dod`) |

## Privacy and the public repository

The repository is meant to be public. Never commit secrets, `.env` files, model weights or `jobs/`
output. Example videos for the README are added deliberately, small and compressed.

## Claude Code

- Project skills are in `.agents/skills`; `.claude/skills` links to it.
- A PostToolUse hook runs `biome check --write` on every edited TS/JS/JSON/CSS file; do not run a
  separate format pass.

## Done

- Work follows the issue → PR loop in `CONTRIBUTING.md` (`task` skill): one issue, one linked
  branch, one PR, squash merge after checks pass. Nothing is pushed to `main` directly.
- Before reporting done, run the `dod` skill: read the diff, run the checks, and say what was
  verified automatically and what still needs a real run on the Mac.
