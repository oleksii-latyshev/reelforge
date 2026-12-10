# Repository and conventions

## Layout

```text
reelforge/
├── apps/
│   ├── web/                  # React + Vite client
│   └── api/                  # Python package `reelforge`: FastAPI server, worker, pipeline
│       ├── scripts/          # standalone uv scripts, e.g. the model benchmark
│       ├── src/reelforge/
│       │   ├── app.py        # FastAPI app
│       │   ├── queue/        # SQLite job queue and worker loop        (stage 4)
│       │   ├── pipeline/     # steps: script … assemble; model manager and metrics
│       │   └── providers/
│       │       ├── local/    # ollama, mflux, depth, kokoro, whisper, ltx
│       │       └── cloud/    # elevenlabs, fal, replicate               (stage 7)
│       └── tests/
│           └── fixtures/     # recorded cloud API responses
├── docs/                     # this documentation; index in docs/README.md
├── jobs/                     # job artifacts, git-ignored
├── pyproject.toml            # uv workspace root and Python tool config
├── turbo.json, package.json  # Bun workspaces and Turborepo tasks
└── biome.json, lefthook.yml
```

Folders marked with a stage are created by that stage ([roadmap](../product/roadmap.md)).

### Workspace tasks

Every workspace exposes the same task names, so `turbo run` covers both languages.

| Task | `apps/web` | `apps/api` |
| --- | --- | --- |
| `dev` | `vite` | `uvicorn reelforge.app:app --reload` |
| `dev:mock` | `vite --mode mock`: the job endpoints answered by an in-memory mock | — |
| `lint` | — (Biome runs at the root) | `ruff check` + `ruff format --check` |
| `check-types` | `tsc` | `mypy` (strict) |
| `test` | `vitest run` | `pytest` |
| `build` | `vite build` | — |
| `worker` | — | `python -m reelforge.queue.worker`: runs queued jobs from `jobs/reelforge.db`, one at a time |

The Python workspace's `package.json` scripts call `uv run --frozen` against the root uv workspace.

## Conventions

- Everything is English: code, docs, commits, UI copy.
- TypeScript: Biome rules in `biome.json` (no `any`, enums, default exports, non-null `!`; kebab-case
  file names). Python: Ruff and mypy strict.
- Python dependencies that only work on Apple Silicon (MLX, mflux, mlx-audio, mlx-whisper, PyTorch
  MPS) go into the optional extra `local` of `apps/api/pyproject.toml` with a
  `sys_platform == 'darwin'` marker, and code that imports them lives only in `providers/local/`,
  imported inside the function that loads the model. Their modules are listed under
  `[[tool.mypy.overrides]]` in the root `pyproject.toml`, because CI type-checks without them. A standalone uv script in `apps/api/scripts/` (such as the
  [benchmark](benchmarks.md)) declares them inline instead. CI runs on Linux and must never import
  them.
- Pipeline steps are tested with fake providers; real models are checked by hand on the Mac and the
  result is written in the PR's Verification section.
- Conventional Commits: `feat(pipeline): …`, `fix(web): …`, `docs: …`.

## Local setup

Requirements: macOS on Apple Silicon, [Bun](https://bun.sh) 1.4, [uv](https://docs.astral.sh/uv/),
[ffmpeg](https://ffmpeg.org), [Ollama](https://ollama.com).

```bash
bun install
uv sync --all-packages --extra local
bun run dev
```

`bun install` also installs the Lefthook pre-commit hook. `bun run verify` runs every check CI runs.

## Tests

| Level | What | Where it runs |
| --- | --- | --- |
| Unit | Pure logic: script parsing, artifact paths, resume rules, ffmpeg command building | CI and pre-commit |
| Pipeline | Full job with fake providers producing tiny placeholder files | CI and pre-commit |
| Web | API client against the [HTTP and SSE contract](../architecture/overview.md#http-and-sse-api) with mocked `fetch` and `EventSource`; job state from events | CI and pre-commit |
| Cloud adapters | Recorded fixtures, no network ([providers](../architecture/providers.md#recorded-fixtures)) | CI and pre-commit |
| Real models | One full run on the Mac with local models; time and peak memory noted | By hand, before merging pipeline changes |
