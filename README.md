# Reelforge

Turn a topic into a 30–45 second vertical video — script, keyframes, motion, English voice-over and
subtitles — generated locally on a 16 GB Apple Silicon Mac, for $0.

**[See how it works](https://oleksii-latyshev.github.io/reelforge/)** ·
**[Try the demo](https://oleksii-latyshev.github.io/reelforge/demo/)** — it replays recorded runs in the
browser.

> **Status:** the pipeline, the job queue, the web app, its workflow editor and the agents work end to end:
> a critic sends the script back up to 3 times and its notes drive the rewrite, though its score is
> not yet a reliable signal ([critic scores](docs/engineering/benchmarks.md#critic-scores)), and a
> review waits for your approval; portfolio
> packaging is in progress ([roadmap](docs/product/roadmap.md)).

## Gallery

Four videos from `reelforge run "<topic>"` with the default local providers, no manual step. Click a
frame to watch; the copies here are compressed to 540×960.

| [![Octopus](docs/media/gallery/octopus.jpg)](docs/media/gallery/octopus.mp4) | [![Honey](docs/media/gallery/honey.jpg)](docs/media/gallery/honey.mp4) | [![Lightning](docs/media/gallery/lightning.jpg)](docs/media/gallery/lightning.mp4) | [![Tardigrades](docs/media/gallery/tardigrade.jpg)](docs/media/gallery/tardigrade.mp4) |
| --- | --- | --- | --- |
| Why octopuses have three hearts | Why honey never spoils | How lightning forms inside a storm cloud | How tardigrades survive in space |
| 39.6 s · 6 scenes · 10.3 min | 42.0 s · 6 scenes · 10.7 min | 37.9 s · 6 scenes · 10.2 min | 46.7 s · 7 scenes · 9.2 min |

Generation time and a peak of 10.6–10.7 GB were measured on a MacBook Pro, M1 Pro, 16 GB. The
character stays recognisable across scenes; in two honey scenes the bee turns blue, the kind of
drift that [character consistency](docs/decisions.md) leaves.

## How it works

```mermaid
flowchart LR
  web["Web app<br/>React + Vite"] -- "HTTP: create job,<br/>regenerate scene" --> api["API<br/>FastAPI"]
  api -- "SSE: step events" --> web
  api -- "queue job" --> db[("SQLite<br/>jobs, steps")]
  worker["Worker process"] -- "claim next job" --> db
  worker --> steps["Pipeline steps<br/>one model at a time"]
  steps --> local["Local providers<br/>Ollama · mflux · Kokoro · mlx-whisper · ffmpeg"]
  steps -. "opt-in" .-> cloud["Cloud providers<br/>ElevenLabs · fal · Replicate"]
  steps --> files[("jobs/&lt;id&gt;/&lt;step&gt;/")]
```

Each job runs these steps in order:

```text
topic ─► script (LLM) ─► keyframes (Flux) ─► depth maps ─► motion (parallax / LTX-Video)
                                                               │
                 final.mp4 ◄─ assemble (ffmpeg) ◄─ subtitles (Whisper) ◄─ voice (Kokoro)
```

- **Local by default.** Ollama, MLX and ffmpeg run natively on the Mac; no paid APIs.
- **One heavy model at a time.** Each step loads its model, processes every scene and unloads it,
  so a full run fits in 16 GB of unified memory.
- **Resumable jobs.** A FastAPI server queues jobs; a worker runs them step by step, streams
  progress over SSE and resumes a failed job from the failed step.
- **Your own workflow.** The web app shows the steps as a graph: add and connect steps, choose a
  model for each, set the style, leave notes, then save the workflow or pass it on as a JSON file.
- **Cloud-ready.** Every step sits behind a provider interface. ElevenLabs runs live on its free
  tier; fal (Kling, Veo, Flux) and Replicate adapters are tested on recorded API responses.

Details: [architecture overview](docs/architecture/overview.md) ·
[pipeline](docs/architecture/pipeline.md) · [providers](docs/architecture/providers.md).

## Providers

Every local provider has run for real on the target Mac. A cloud provider is *Verified live* only
if it was called for real; *Ready to connect* means it is tested on recorded API responses and has
never been called with a key ([provider status](docs/architecture/providers.md#provider-status)).

| Step | Local (default) | Cloud (opt-in) |
| --- | --- | --- |
| Script | Ollama | — |
| Keyframes | mflux (FLUX.1 schnell) | fal, Replicate (FLUX.1 schnell) — Ready to connect |
| Motion | Depth parallax; LTX-Video for scenes marked `video` (experiment, `--video`) | fal (Kling O3, Veo 3 Fast), Replicate (Kling 2.6) — Ready to connect |
| Voice | Kokoro | ElevenLabs (Flash v2.5, free tier) — Verified live |
| Subtitles | mlx-whisper | — |

## Measured on a 16 GB Mac

One full run of `reelforge run "Why octopuses have three hearts"` on a MacBook Pro, M1 Pro, 16 GB:
6 scenes, 38.7 s of video, 11.8 min in all. Every step stayed under the 11 GB limit.

| Step | Wall (s) | Peak memory (GB) |
| --- | --- | --- |
| script (Qwen3 8B) | 33.7 | 6.1 |
| keyframes (FLUX.1 schnell, 4-bit) | 565.3 | 10.6 |
| depth | 20.2 | 1.6 |
| voice (Kokoro) | 12.0 | 3.8 |
| subtitles (Whisper) | 22.5 | 3.2 |
| motion (parallax) | 40.0 | 1.4 |
| assemble | 14.1 | 0.6 |

Keyframes take most of the time: about 90 s per scene. Method, per-model numbers and LTX-Video:
[benchmarks](docs/engineering/benchmarks.md).

## Quick start

Requirements: macOS on Apple Silicon with 16 GB, [Bun](https://bun.sh) 1.4,
[uv](https://docs.astral.sh/uv/), [ffmpeg](https://ffmpeg.org), [Ollama](https://ollama.com) running
with the script model pulled (`ollama pull qwen3:8b`).

```bash
bun install && uv sync --all-packages --extra local && bun run start
```

`bun run start` starts the web app, the API on port 8000 and the worker. Open the URL Vite prints,
enter a topic and follow the steps; the first run downloads the model weights.

To make a video from the command line, with Ollama running (`ollama serve`, `ollama pull qwen3:8b`):

```bash
uv run --all-packages reelforge run "Why octopuses have three hearts"
```

It prints each step as it starts and finishes and writes `jobs/<date-time>/assemble/final.mp4`.

Other agents, such as Claude Code or Claude Desktop, can make videos through the MCP server
`reelforge-mcp`: create a job, wait for it, get the MP4
([setup](docs/architecture/overview.md#mcp-server)).

Experiment: scenes set to `"motion": "video"` in `script.json` get generated motion from LTX-Video
with `--video`. It needs ComfyUI ([setup](docs/engineering/repository.md#comfyui-for-video-scenes-optional))
and is slow: about 3.3 min per clip on an M1 Pro 16 GB against seconds for parallax, and details
can melt in the first half second ([benchmarks](docs/engineering/benchmarks.md#ltx-video)).

## Development

| Command | What it does |
| --- | --- |
| `bun run start` | Web app, API and worker |
| `bun run dev` | Web app and API with reload, no worker |
| `bun run check` | Biome format and lint |
| `bun run check:conventions` | Rules no linter covers: no comments, a `flow.md` per web feature, one stylesheet |
| `bun run verify` | Everything CI runs: Biome, conventions, Knip, Ruff, mypy, tests, build |

How code is written: [CODE_REQUIREMENTS.md](CODE_REQUIREMENTS.md) and
[`docs/engineering/`](docs/engineering). Documentation index: [docs/README.md](docs/README.md).

## Licence

The code is licensed under [Apache-2.0](LICENSE). Model weights are not part of the repository; they
are downloaded on first run and keep their own licences:

| Model | Licence |
| --- | --- |
| [FLUX.1 schnell](https://huggingface.co/black-forest-labs/FLUX.1-schnell) | Apache-2.0 |
| [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) | Apache-2.0 (the Base and Large models are non-commercial) |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | Apache-2.0 |
| [Whisper](https://huggingface.co/openai/whisper-large-v3-turbo) | MIT |
| [Qwen3 8B](https://huggingface.co/Qwen/Qwen3-8B) | Apache-2.0 |
| [Gemma 3](https://ai.google.dev/gemma/terms) | Gemma Terms of Use, with a prohibited-use policy |
| [LTX-Video](https://huggingface.co/Lightricks/LTX-Video) | Per version: Open RAIL-M for 2B 0.9.5, LTXV Open Weights License from 0.9.6 (free below $10M annual revenue); both restrict some uses and require disclosing output as machine-generated |
| [T5-XXL](https://huggingface.co/google/t5-v1_1-xxl) (LTX-Video's text encoder) | Apache-2.0 |

Check a model's licence before using its output commercially.
