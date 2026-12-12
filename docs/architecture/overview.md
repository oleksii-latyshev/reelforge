# Architecture overview

A browser client talks to a FastAPI server; jobs wait in a SQLite queue; one worker process runs
each job through the pipeline, one step and one heavy model at a time. Everything runs natively on
the Mac: no Docker, no external services by default.

## System shape

```text
apps/web (React + Vite)
   │  HTTP: create job, regenerate scene, fetch files
   │  SSE:  job and step events
   ▼
apps/api — FastAPI ───── writes ────► SQLite (jobs, steps)
                                         ▲
                                         │ claims the next queued job
apps/api — worker process ───────────────┘
   │  runs pipeline steps in order, one model loaded at a time
   ├─► local providers: Ollama, mflux, Depth Anything, Kokoro, mlx-whisper, ComfyUI, ffmpeg
   ├─► cloud providers (opt-in): ElevenLabs; fal and Replicate are fixture-tested only
   └─► jobs/<job-id>/<step>/  artifacts on disk
```

The API and the worker are separate processes from the same Python package, so a model crash or a
long step never blocks HTTP. The worker handles one job at a time: 16 GB holds one heavy model, so
there is nothing to gain from running jobs in parallel.

## Life of a job

1. The client posts a topic; the API stores a job with status `queued` and returns its id.
2. The worker claims the oldest `queued` job and sets it to `running`.
3. For each step in [pipeline order](pipeline.md#steps) the worker skips steps already `done`,
   loads the step's model, processes every scene, writes artifacts, unloads the model and records
   time and peak memory.
4. The API streams step changes to the client over SSE.
5. After assembly the job is `done` and the video is served from `jobs/<job-id>/assemble/`.
6. Regenerating a scene resets that scene's outputs in the affected steps and re-queues the job;
   resume skips everything else.

## Statuses

| Entity | Statuses |
| --- | --- |
| Job | `queued` → `running` → `done` \| `failed` |
| Step | `pending` → `running` → `done` \| `failed` \| `skipped` |

A failed step keeps its error message; restarting the job resumes from that step.

## HTTP and SSE API

All endpoints are under `/api`. Vite proxies `/api` to `127.0.0.1:8000` in development.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Liveness |
| `POST /api/jobs` | Create a job from `{ topic, providers? }` |
| `GET /api/jobs/{id}` | Job, its steps and scenes |
| `GET /api/jobs/{id}/events` | SSE stream: `step` (status, progress, timing), `scene` (new artifact), `job` (final status) |
| `POST /api/jobs/{id}/scenes/{n}/regenerate` | Regenerate one scene, optionally with an edited prompt |
| `POST /api/jobs/{id}/retry` | Resume a failed job from the failed step |
| `GET /api/jobs/{id}/files/{path}` | Artifacts: keyframes, audio, the final MP4 |

Bodies are JSON with snake_case keys. The schemas are Pydantic models in `reelforge/app.py` (and
`JobProviders` in `reelforge/cli.py`); this section is the contract, and the web client
(`apps/web/src/api.ts`) and its dev mock (`apps/web/dev/mock-api.ts`) follow it.

| Shape | Fields |
| --- | --- |
| Job | `id`, `topic`, `status` (job status), `steps` (all seven, in [pipeline order](pipeline.md#steps)), `video` (path under `files/`, e.g. `assemble/final.mp4`, or `null` until `done`) |
| Step | `name`, `status` (step status), `scenes_done`, `scenes_total` (`null` for `script` and `assemble`), `seconds` and `peak_memory_mb` (`null` until measured), `error` (`null` unless `failed`) |

- `POST /api/jobs` takes `{ "topic": "…", "providers": { "voice": "kokoro" } }` and answers `201`
  with the job. The topic is 1–200 characters after trimming. `providers` is optional and only
  the voice is selectable: `kokoro` (default) or `elevenlabs`, which needs `ELEVENLABS_API_KEY`
  ([keys](providers.md#keys)); fal and Replicate are not selectable. The choice is stored with the
  job, so a retry uses the same voice.
- `POST /api/jobs/{id}/retry` answers `202` with the job, now `queued`, or `409` if the job is not
  `failed`.
- `GET /api/jobs/{id}/files/{path}` serves a file inside the job's folder; a missing file or a path
  that leads outside the folder answers `404`.
- A step's `error` is one line for people: what happened and one way forward ("Ollama is not
  running. Start it and press Retry."). Unexpected failures get a generic line; tracebacks go to
  the API log, never to the client.
- An error response has the status code and `{ "detail": "…" }` worded the same way; a rejected
  request (`422`) also gets one line, not a list.
- The event stream sends `event: step` with a Step and `event: job` with `{ status, video }`. On
  connect it first sends every step and the job's current state, so a client that reloads or
  reconnects catches up. After a `job` event with `done` or `failed` the server ends the stream
  and the client closes it, so the browser does not reconnect.
- Scene data (`scenes` in the job, the `scene` event) and `POST /api/jobs/{id}/scenes/{n}/regenerate`
  are specified with keyframe previews (#13) and are not built yet.
