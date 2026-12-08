# Roadmap

Stages run in order; each ends with something that runs and can be shown. Dates are set only after
stage 1 gives real timings. Each stage is a GitHub milestone; its issues hold the work
([CONTRIBUTING](../../CONTRIBUTING.md#3-labels-and-milestones)).

## Stage 0 — Foundations (done)

Monorepo (Bun + Turborepo, uv workspace), Biome, Ruff, mypy, Lefthook, CI, these docs, a
`/api/health` endpoint and an empty web app.

## Stage 1 — Benchmarks on the target machine

A script loads each local model once, runs one representative input, and records wall time and
peak memory: Ollama LLM, Flux schnell 4-bit, Depth Anything V2 Small, Kokoro, mlx-whisper.

- **Done when:** `docs/engineering/benchmarks.md` holds the table; the models, quantisation and
  keyframe resolution that fit 16 GB are chosen and recorded in [decisions](../decisions.md); the
  peak-memory limit for the pipeline is set ([memory budget](../architecture/pipeline.md#memory-budget)).

## Stage 2 — Pipeline from the command line

`reelforge run "<topic>"` produces an MP4: script as JSON, keyframes, depth parallax, Kokoro voice,
subtitles, assembly ([pipeline](../architecture/pipeline.md)).

- **Done when:** a 30–45 s video of 6–8 scenes is generated with no manual step.

## Stage 3 — Model manager and resume

Models load one per step and unload after it; every step records time and peak memory; finished
steps are skipped on restart.

- **Done when:** a job killed mid-step resumes from that step; peak memory stays under the stage 1
  limit for a full run.

## Stage 4 — API and queue

FastAPI, a SQLite job queue, a separate worker process, SSE with step statuses
([overview](../architecture/overview.md)).

- **Done when:** a job is created over HTTP and its progress is followed through the event stream.

## Stage 5 — Web app

React + Vite: topic form, per-step progress, keyframe previews, regenerate one scene, video player.

- **Done when:** topic to video works in the browser without touching the terminal.

## Stage 6 — Character consistency

The character description from the script goes into every keyframe prompt with a fixed seed; if
that is not enough, a character LoRA or a reference image.

- **Done when:** the character is recognisable across all keyframes of one video on three test
  topics.

## Stage 7 — Cloud adapters

ElevenLabs live on the free tier; fal and Replicate adapters written from the API docs and tested
on recorded responses ([providers](../architecture/providers.md)).

- **Done when:** the voice provider switches in the job config; fal and Replicate tests pass with
  no network.

## Stage 8 — AI video for selected scenes

LTX-Video through ComfyUI for scenes the script marks as `motion: video`.

- **Done when:** the time per scene is measured. If it is unacceptable, the stage stays optional
  and the README presents it as an experiment.

## Stage 9 — Portfolio packaging

- A 1–2 minute demo video: topic → steps → scene regenerated → finished video.
- A gallery of 3–5 finished videos.
- README with the architecture diagram, one-command start, benchmark table and provider status.
- An article: a generative video pipeline in 16 GB for $0 — what fit, what did not, and how the
  same pipeline switches to Kling or Veo through fal.
