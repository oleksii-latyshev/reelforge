# Reelforge

Turn a topic into a 30–45 second vertical video — script, keyframes, motion, English voice-over and
subtitles — generated locally on a 16 GB Apple Silicon Mac, for $0.

> **Status:** early development. The foundations are in place; the pipeline is being built stage by
> stage ([roadmap](docs/product/roadmap.md)).

## How it works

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
- **Cloud-ready.** Every step sits behind a provider interface. ElevenLabs runs live on its free
  tier; fal (Kling, Veo, Flux) and Replicate adapters are tested on recorded API responses.

Details: [architecture overview](docs/architecture/overview.md) ·
[pipeline](docs/architecture/pipeline.md) · [providers](docs/architecture/providers.md).

## Providers

Planned providers; the table gains a status column as each one is built.

| Step | Local (default) | Cloud (stage 7) |
| --- | --- | --- |
| Script | Ollama | — |
| Keyframes | mflux (FLUX.1 schnell) | fal, Replicate — fixture-tested |
| Motion | Depth parallax, LTX-Video | fal (Kling, Veo), Replicate — fixture-tested |
| Voice | Kokoro | ElevenLabs — live, free tier |
| Subtitles | mlx-whisper | — |

## Quick start

Requirements: macOS on Apple Silicon, [Bun](https://bun.sh) 1.4, [uv](https://docs.astral.sh/uv/),
[ffmpeg](https://ffmpeg.org), [Ollama](https://ollama.com).

```bash
bun install
uv sync --all-packages
bun run dev
```

The web app opens on Vite's port and proxies `/api` to the FastAPI server on port 8000.

## Development

| Command | What it does |
| --- | --- |
| `bun run dev` | Web app and API with reload |
| `bun run check` | Biome format and lint |
| `bun run verify` | Everything CI runs: Biome, Ruff, mypy, pytest, type checks, build |

Conventions and repository layout: [docs/engineering/repository.md](docs/engineering/repository.md).
Documentation index: [docs/README.md](docs/README.md).
