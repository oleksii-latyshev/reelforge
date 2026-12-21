# Reelforge agent guide

This file is the only agent instruction file: Claude Code, Codex and other agents load it directly.
There is deliberately no `CLAUDE.md`; while one exists, Claude Code reads it instead of this file.

## Status

The pipeline, the job queue, the graph engine, the web app, its workflow editor and the agents
(stages 0–8 and 10–12) work end to end; stage 9 is in progress and stage 13 is not started.
`docs/product/roadmap.md` lists the stages. Until a part is built, its document is
the specification: build what it says, and change the document (and `docs/decisions.md` for a
settled choice) in the same change when the plan changes.

## Where to look

`docs/README.md` maps every question to the file and section that answers it. Read only that
section; never read the docs end to end "for context".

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

- Everything is English: code, docs, commits, UI copy.
- Bun is the package manager (`bun install`, `bun run <task>`); Turborepo runs tasks across
  workspaces; Python uses `uv` with one workspace at the root.
- Apple-Silicon-only libraries (MLX, mflux, mlx-audio, mlx-whisper) are imported only in
  `apps/api/src/reelforge/providers/local/` and in standalone uv scripts under `apps/api/scripts/`
  (own inline dependencies); CI runs on Linux and must never import them.
- **Look things up instead of guessing.** FastAPI, MLX, mflux, Ollama, fal, Replicate, ElevenLabs,
  Turborepo and Bun APIs change between versions: read the installed package's docs or the
  official API reference before using an API not yet used in this repository.
- Task recipes live in `.agents/skills/` (`task`, `dod`, `writing`); use the one that matches.

## Rules and what enforces them

Rules a tool enforces need no rereading: run the tool and follow its error message. When the same
mistake is corrected twice, add a tool check for it and a row here.

| Rule | Enforced by |
| --- | --- |
| Formatting; no `any`, enums, default exports, non-null `!`, floating promises, import cycles; `kebab-case` files | Biome (`bun run check`) |
| Python lint and format, strict types, tests | Ruff, mypy, pytest through Turborepo (`bun run lint`, `bun run check-types`, `bun run test`) |
| All of the above before commit | Lefthook `pre-commit`; CI (`.github/workflows/ci.yml`) |
| Invariants above, docs in sync, no secrets | *review* (`dod`) |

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

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": true` in the root `turbo.json` or `turbo.jsonc` to opt in; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
