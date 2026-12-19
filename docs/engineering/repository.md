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
│       │   ├── workflow/     # workflow.json model, node registry, scheduler, cache (stage 10)
│       │   └── providers/
│       │       ├── local/    # ollama, mflux, depth, kokoro, whisper, ltx
│       │       └── cloud/    # elevenlabs, fal, replicate               (stage 7)
│       └── tests/
│           └── fixtures/     # recorded cloud API responses
├── landing/                  # public site: 3D scroll story (Vite, three.js) and the demo
│   ├── public/demo/          # clickable prototype on recorded runs, plain files, not linted
│   └── src/story/            # the 3D scene, one file per part; timeline.ts holds the playhead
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

### Landing page

`landing/` is a static site. `bun run --cwd landing site` serves it on port 4321; it is not part of
`bun run dev`. `build`, `check-types` and `test` run through Turborepo like the other workspaces.

- The scroll position is the playhead of one 3D scene. Pictures, depth maps, narration, step times
  and memory come from the recorded gallery runs (`src/recording.json`, `src/voice.json`,
  `public/story/`).
- With reduced motion or without WebGL the story is shown as ordinary sections.
- `public/demo/` replays recorded runs and shows the design of the workflow editor, unbuilt steps
  included; it generates nothing and says so. The real editor (Stage 11) replaces it.

Every push to `main` that changes `landing/` deploys it to GitHub Pages
(`.github/workflows/landing.yml`), at `https://oleksii-latyshev.github.io/reelforge/`. The workflow
is skipped while the repository is private. After making it public, turn Pages on once and start
the first deployment:

```bash
gh api -X POST repos/oleksii-latyshev/reelforge/pages -f build_type=workflow
gh workflow run landing.yml
```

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
bun run start
```

`bun run start` runs `dev` and `worker` together; `bun run dev` alone serves the web app and the API
without running jobs. A plain `uv sync` removes the `local` extra; run it with `--extra local` on
the Mac. `bun install` also installs the Lefthook pre-commit hook. `bun run verify` runs every
check CI runs.

### ComfyUI for video scenes (optional)

Only `--video` needs it ([pipeline](../architecture/pipeline.md#depth-and-motion)).
ComfyUI lives outside the repository, by default in `~/ComfyUI` (`REELFORGE_COMFYUI` points
elsewhere), with its own environment in `.venv`; Reelforge starts it on port 8189 and stops it.
The server's output goes to `reelforge.log` in that folder.

```bash
git clone https://github.com/comfyanonymous/ComfyUI ~/ComfyUI
cd ~/ComfyUI && uv venv --python 3.12 && uv pip install -r requirements.txt
```

Download two model files, about 16 GB in all:

| File | Folder in ComfyUI | Size | From |
| --- | --- | --- | --- |
| `ltxv-2b-0.9.8-distilled.safetensors` | `models/checkpoints` | 6.3 GB | [Lightricks/LTX-Video](https://huggingface.co/Lightricks/LTX-Video) |
| `t5xxl_fp16.safetensors` | `models/text_encoders` | 9.8 GB | [comfyanonymous/flux_text_encoders](https://huggingface.co/comfyanonymous/flux_text_encoders) |

The fp8 versions of both are smaller but do not run on the Mac GPU (MPS). Then split the
checkpoint into its diffusion model and VAE, which load one at a time
([benchmarks](benchmarks.md#ltx-video)); this writes 6.3 GB more, and the checkpoint itself is no
longer needed afterwards:

```bash
~/ComfyUI/.venv/bin/python apps/api/scripts/split_ltxv_checkpoint.py ~/ComfyUI
```

## Tests

| Level | What | Where it runs |
| --- | --- | --- |
| Unit | Pure logic: script parsing, artifact paths, resume rules, ffmpeg command building | CI and pre-commit |
| Pipeline | Full job with fake providers producing tiny placeholder files | CI and pre-commit |
| Web | API client against the [HTTP and SSE contract](../architecture/overview.md#http-and-sse-api) with mocked `fetch` and `EventSource`; job state from events | CI and pre-commit |
| Cloud adapters | Recorded fixtures, no network ([providers](../architecture/providers.md#recorded-fixtures)) | CI and pre-commit |
| Real models | One full run on the Mac with local models; time and peak memory noted | By hand, before merging pipeline changes |
