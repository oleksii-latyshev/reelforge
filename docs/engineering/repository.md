# Repository and conventions

## Layout

```text
reelforge/
├── apps/
│   ├── web/                  # React + Vite client
│   ├── landing/              # public site: 3D scroll story (Astro, three.js) and the demo
│   │   ├── public/demo/      # clickable prototype on recorded runs, plain files, not linted
│   │   └── src/              # pages, app, sections, core, shared (LANDING.md)
│   └── api/                  # Python package `reelforge`: FastAPI server, worker, pipeline
│       ├── scripts/          # standalone uv scripts, e.g. the model benchmark
│       ├── reelforge/
│       │   ├── app.py        # FastAPI app: the composition root
│       │   ├── cli.py        # `reelforge run` and `reelforge regenerate`
│       │   ├── worker.py     # the worker process: runs queued jobs through the jobs module
│       │   ├── mcp_server.py # `reelforge-mcp`: starts the MCP server on stdio
│       │   ├── core/         # ApiError, Settings, the SQLite schema and connect, the health route
│       │   ├── shared/       # product-agnostic types (JsonValue)
│       │   └── modules/      # layered modules: jobs, workflows, saved_workflows, steps, providers, notifications, mcp (BACKEND.md)
│       │       └── providers/infra/
│       │           ├── local/  # ollama, mflux, depth, kokoro, whisper, parallax, comfyui, ltx
│       │           └── cloud/  # elevenlabs, fal, replicate
│       └── tests/
│           └── fixtures/     # recorded cloud API responses
├── docs/                     # this documentation; index in docs/README.md
├── jobs/                     # job artifacts, git-ignored
├── pyproject.toml            # uv workspace root and Python tool config
├── turbo.json, package.json  # Bun workspaces and Turborepo tasks
└── biome.json, lefthook.yml
```

Folders marked with a stage are created by that stage ([roadmap](../product/roadmap.md)).
[`CODE_REQUIREMENTS.md`](../../CODE_REQUIREMENTS.md#1-where-code-lives) §1 has the layers inside each app.

### Workspace tasks

Every workspace exposes the same task names, so `turbo run` covers both languages.

| Task | `apps/web` | `apps/api` |
| --- | --- | --- |
| `dev` | `vite` | `uvicorn reelforge.app:app --reload` |
| `dev:mock` | `vite --mode mock`: the job endpoints answered by an in-memory mock | — |
| `lint` | — (Biome runs at the root) | `ruff check` + `ruff format --check` |
| `check-types` | `tsc` | `mypy` (strict) |
| `test` | `bun test src` | `pytest` |
| `test:e2e` | `playwright test`, after `build` ([testing](TESTING.md#3-e2e-page-object-model-with-fixtures)) | — |
| `build` | `vite build` | — |
| `worker` | — | `python -m reelforge.worker`: runs queued jobs from `jobs/reelforge.db`, one at a time |

The Python workspace's `package.json` scripts call `uv run --frozen` against the root uv workspace.

`bun run dev:mock` runs the web app without the API: `vite --mode mock` answers `/api` from the
in-memory mock in `apps/web/dev/` instead of proxying to `127.0.0.1:8000`. The mock follows the
[HTTP and SSE API](../architecture/overview.md#http-and-sse-api).

- A topic containing "fail" makes the voice step fail once, so Retry can be clicked through.
- Every critic scores 6, then 9, then 10. With the default pass score of 8 a loop passes in round 2;
  a stricter one reaches its limit.
- An ElevenLabs key counts as set, so a cloud model can be chosen.
- Importing a workflow checks only its step types; the real API also checks models and settings.
- The memory estimates copy the peaks in `modules/workflows/domain/check.py`.
- `dev/mock-workflow.json` is the real API's answer to `GET /api/nodes` and
  `GET /api/workflows/templates` with no cloud key set. Save it again when the registry or a
  template changes.

### Landing page

`apps/landing/` is a static Astro site. `bun run --cwd apps/landing site` serves it on port 4321; it
is not part of `bun run dev`. `build`, `check-types` and `test` run through Turborepo like the other
workspaces.

- The scroll position is the playhead of one 3D scene. Pictures, depth maps, narration, step times
  and memory come from the recorded gallery runs (`src/core/recorded-run/`, `public/story/`).
- The text is in the HTML, and CSS shows only the opening chapter until the script runs.
- `src/sections/story/scene/scene.worker.ts` draws the 3D scene in a worker on an `OffscreenCanvas`,
  so three.js never blocks the page. The page (`src/sections/story/playback/`) owns the playhead,
  the text, the sound and the video, and sends the worker its state (`scene/messages.ts`).
- Until the scene has loaded, the opening is a picture of its first frame,
  `src/sections/opening/opening-*.webp`. Take these pictures again when the opening pose, its
  pictures or the canvas size rules change, or the switch to the live scene becomes visible.
- With reduced motion, without WebGL or without scripts the story is shown as ordinary sections.
- "Under the hood" (`src/sections/services/services.astro`) is a simplified
  [system shape](../architecture/overview.md#system-shape); change both together.
- `public/demo/` replays recorded runs and shows the design of the workflow editor, unbuilt steps
  included; it generates nothing and says so. The real editor is in `apps/web`.

`.github/workflows/landing.yml` runs on every pull request and push to `main` that changes
`apps/landing/`. It builds the site and measures it with Lighthouse (mobile, the median of three
runs), with WebGL drawn in software because the runner has no GPU. All four scores must be 100
(`apps/landing/lighthouserc.json`); the scores go to a comment on the pull request. A push to `main`
that passes is deployed to GitHub Pages, at `https://oleksii-latyshev.github.io/reelforge/`.
`bun run --cwd apps/landing lighthouse` measures the last build locally.

It is skipped in a private copy of the repository, where the Free plan has no GitHub Pages.
`gh workflow run landing.yml` deploys again without a change.

## Conventions

How code is written (principles, layers, style, errors, tooling) is in
[`CODE_REQUIREMENTS.md`](../../CODE_REQUIREMENTS.md) and the guides beside this file. What is
specific to this repository's setup:

- Python dependencies that only work on Apple Silicon (MLX, mflux, mlx-audio, mlx-whisper, PyTorch
  MPS) go into the optional extra `local` of `apps/api/pyproject.toml` with a
  `sys_platform == 'darwin'` marker, and code that imports them lives only in `modules/providers/infra/local/`,
  imported inside the function that loads the model. Their modules are listed under
  `[[tool.mypy.overrides]]` in the root `pyproject.toml`, because CI type-checks without them. A standalone uv script in `apps/api/scripts/` (such as the
  [benchmark](benchmarks.md)) declares them inline instead. CI runs on Linux and must never import
  them.
- `mflux` stays on 0.24, because the keyframes providers use its internals (`PromptEncoder`,
  `MemorySaver`). It needs `huggingface-hub` below 2, which keeps `transformers` below 5.27.
- On Linux `mflux` pins `mlx[cuda13]==0.32.2`, which conflicts with `mlx-audio`'s `mlx>=0.32.4` when
  uv resolves that platform. The root `pyproject.toml` overrides `mlx` for macOS only.
- `en-core-web-sm` is the spaCy model of Kokoro's English phonemizer (`misaki`). Without it, the
  phonemizer tries to install it with pip.
- Pipeline steps are tested with fake providers; real models are checked by hand on the Mac and the
  result is written in the PR's Verification section.
- Conventional Commits: `feat(pipeline): …`, `fix(web): …`, `docs: …`.

## Local setup

Requirements: macOS on Apple Silicon with 16 GB and [mise](https://mise.jdx.dev)
(`brew install mise`). `mise.toml` pins the tools: Bun, uv, ffmpeg (from conda-forge) and Ollama.

```bash
mise run start
```

| Task | What it does |
| --- | --- |
| `mise run install` | `bun install` and `uv sync --all-packages --extra local` |
| `mise run ollama` | starts Ollama in the background unless it is running (log in `jobs/ollama.log`), pulls the script model (`DEFAULT_MODEL` in `modules/providers/infra/local/ollama.py`) unless it is there |
| `mise run start` | both of the above, then `bun run start` |

Each task installs a missing tool first, and a repeated run only checks what is there. mise asks
once to trust the repository's `mise.toml`. An Ollama started this way keeps running after Reelforge
stops; stop it with `pkill -f "ollama serve"`.

Without mise, install [Bun](https://bun.sh) 1.4, [uv](https://docs.astral.sh/uv/),
[ffmpeg](https://ffmpeg.org) and [Ollama](https://ollama.com), start Ollama, then:

```bash
ollama pull qwen3:8b
bun install
uv sync --all-packages --extra local
bun run start
```

`bun run start` runs `dev` and `worker` together; `bun run dev` alone serves the web app and the API
without running jobs. A plain `uv sync` removes the `local` extra; run it with `--extra local` on
the Mac. The frame critic needs one more model, `ollama pull qwen3-vl:8b-instruct-q4_K_M`
(6.2 GB); no other step uses it. `bun install` also installs the Lefthook pre-commit hook. `bun run verify` runs every
check CI runs.

To make a video from the command line, with Ollama running:

```bash
uv run --all-packages reelforge run "Why octopuses have three hearts"
```

It prints each step as it starts and finishes and writes `jobs/<date-time>/assemble/final.mp4`.
Other agents, such as Claude Code or Claude Desktop, can make videos through the MCP server
`reelforge-mcp` ([setup](../architecture/overview.md#mcp-server)).

### ComfyUI for video scenes (optional)

Only `--video` needs it ([pipeline](../architecture/pipeline.md#depth-and-motion)).
It is an experiment: scenes set to `"motion": "video"` in `script.json` get generated motion from
LTX-Video, at about 3.3 min per clip on an M1 Pro 16 GB against seconds for parallax, and details
can melt in the first half second ([benchmarks](benchmarks.md#ltx-video)).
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

What is tested where and how: [`TESTING.md`](TESTING.md). Unit, behaviour, pipeline and cloud
adapter tests run in pre-commit and CI; a pipeline change also gets one full run on the Mac with
local models, with time and peak memory noted in the PR.
