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
| Keyframes | mflux (FLUX.1 schnell) | fal, Replicate (FLUX.1 schnell) — Ready to connect |
| Motion | Depth parallax; LTX-Video for scenes marked `video` (experiment, `--video`) | fal (Kling O3, Veo 3 Fast), Replicate (Kling 2.6) — Ready to connect |
| Voice | Kokoro | ElevenLabs (Flash v2.5, free tier) — Verified live |
| Subtitles | mlx-whisper | — |

## Quick start

Requirements: macOS on Apple Silicon, [Bun](https://bun.sh) 1.4, [uv](https://docs.astral.sh/uv/),
[ffmpeg](https://ffmpeg.org), [Ollama](https://ollama.com).

```bash
bun install
uv sync --all-packages --extra local
bun run dev
```

The web app opens on Vite's port and proxies `/api` to the FastAPI server on port 8000.

To make a video from the command line, with Ollama running (`ollama serve`, `ollama pull qwen3:8b`):

```bash
uv run --all-packages reelforge run "Why octopuses have three hearts"
```

It prints each step as it starts and finishes and writes `jobs/<date-time>/assemble/final.mp4`.

Experiment: scenes set to `"motion": "video"` in `script.json` get generated motion from LTX-Video
with `--video`. It needs ComfyUI ([setup](docs/engineering/repository.md#comfyui-for-video-scenes-optional))
and is slow: about 3.3 min per clip on an M1 Pro 16 GB against seconds for parallax, and details
can melt in the first half second ([benchmarks](docs/engineering/benchmarks.md#ltx-video)).

## Development

| Command | What it does |
| --- | --- |
| `bun run dev` | Web app and API with reload |
| `bun run check` | Biome format and lint |
| `bun run verify` | Everything CI runs: Biome, Ruff, mypy, pytest, type checks, build |

Conventions and repository layout: [docs/engineering/repository.md](docs/engineering/repository.md).
Documentation index: [docs/README.md](docs/README.md).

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
