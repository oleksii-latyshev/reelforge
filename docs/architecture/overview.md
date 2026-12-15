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

1. The client posts a topic, and optionally a [workflow](pipeline.md#workflows) (default: the
   `explainer-reel` template); the API stores the workflow once, a job with status `queued` and
   one `pending` node run per node, and returns the job's id. A job is one run of a workflow.
2. The worker claims the oldest `queued` job and sets it to `running`.
3. For each node in [scheduler order](pipeline.md#scheduler) the worker skips nodes that are
   [cache](pipeline.md#cache) hits, loads the node's model, processes every scene, writes
   artifacts, unloads the model and records time and peak memory.
4. The API streams node and step changes to the client over SSE.
5. After assembly the job is `done` and the video is served from `jobs/<job-id>/assemble/`.
6. Regenerating a scene resets that scene's outputs in the affected steps and re-queues the job;
   resume skips everything else.

## Statuses

| Entity | Statuses |
| --- | --- |
| Job | `queued` → `running` → `done` \| `failed` |
| Step (a node run) | `pending` → `running` → `done` \| `failed` \| `skipped` |

A failed step keeps its error message; restarting the job resumes from that step.

SQLite (`reelforge/queue/store.py`, `jobs/reelforge.db`) has three tables: `workflows` (each
definition once, its id a hash of its JSON), `jobs` (topic, providers, `workflow_id`, status) and
`node_runs` (one row per node of a job's workflow, in scheduler order). A database from before
workflows is migrated when opened: its `steps` rows become node runs, and its jobs, with no
`workflow_id`, run the template.

## HTTP and SSE API

All endpoints are under `/api`. Vite proxies `/api` to `127.0.0.1:8000` in development.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Liveness |
| `POST /api/jobs` | Create a job from `{ topic, providers?, workflow? }` |
| `GET /api/jobs/{id}` | Job, its steps and scenes |
| `GET /api/jobs/{id}/events` | SSE stream: `step` (status, progress, timing), `node` (the same per node), `scene` (new artifact), `job` (final status) |
| `POST /api/jobs/{id}/scenes/{n}/regenerate` | Regenerate one scene, optionally with an edited prompt |
| `POST /api/jobs/{id}/retry` | Resume a failed job from the failed step |
| `GET /api/jobs/{id}/files/{path}` | Artifacts: keyframes, audio, the final MP4 |
| `GET /api/nodes` | The node registry: ports, params as JSON Schema, providers |
| `GET /api/workflows/templates` | The built-in workflows: `[{ id, workflow }]` |

Bodies are JSON with snake_case keys. The schemas are Pydantic models in `reelforge/app.py` (and
`JobProviders` in `reelforge/cli.py`); this section is the contract, and the web client
(`apps/web/src/api.ts`) and its dev mock (`apps/web/dev/mock-api.ts`) follow it.

| Shape | Fields |
| --- | --- |
| Job | `id`, `topic`, `status` (job status), `steps` (every node but `topic`, in [scheduler order](pipeline.md#scheduler); the template's seven), `scenes`, `video` (path under `files/` of the last node with a Video output, e.g. `assemble/final.mp4`, or `null` until `done`) |
| Scene | `number` (from 1), `narration`, `image_prompt`, `keyframe` (path under `files/`, e.g. `keyframes/scene-01.png`, or `null` until drawn), `keyframe_version` (an integer that changes whenever the keyframe file is rewritten, `null` without a keyframe) |
| Step | `name` (the node id), `status` (step status), `scenes_done`, `scenes_total` (`null` for nodes that are not per scene), `seconds` and `peak_memory_mb` (`null` until measured), `error` (`null` unless `failed`) |
| Node | `id`, `type`, and the Step fields after `name`; the `topic` node included |
| Node type | `type`, `title`, `description`, `inputs` and `outputs` (port name → port type), `params` (JSON Schema), `providers` (`id`, `title`, `local`, `key`: the env variable a cloud one needs, `available`: local or its key set) |

- `POST /api/jobs` takes `{ "topic": "…", "providers": { "voice": "kokoro" } }` and answers `201`
  with the job. The topic is 1–200 characters after trimming. `providers` is optional and only
  the voice is selectable: `kokoro` (default) or `elevenlabs`, which needs `ELEVENLABS_API_KEY`
  ([keys](providers.md#keys)). The choice is stored with the job and set on every `voice` node, so a
  retry uses the same voice. `workflow` is an optional `workflow.json`; its `topic` nodes get the
  job's topic. A workflow that does not [validate](pipeline.md#format), including a cloud provider
  whose key is not set, answers `422` with one line.
- `POST /api/jobs/{id}/retry` answers `202` with the job, now `queued`, or `409` if the job is not
  `failed`.
- `GET /api/jobs/{id}/files/{path}` serves a file inside the job's folder; a missing file or a path
  that leads outside the folder answers `404`. Files are sent with `Cache-Control: no-cache`,
  because regenerating a scene rewrites files under the same name, such as `assemble/final.mp4`.
- A step's `error` is one line for people: what happened and one way forward ("Ollama is not
  running. Start it and press Retry."). Unexpected failures get a generic line; tracebacks go to
  the API log, never to the client.
- An error response has the status code and `{ "detail": "…" }` worded the same way; a rejected
  request (`422`) also gets one line, not a list.
- `scenes` is empty until `script.json` exists. It is read from the job folder, not the database. The
  client appends `?v=<keyframe_version>` to the keyframe URL, so a redrawn keyframe is not shown from
  the browser cache.
- `POST /api/jobs/{id}/scenes/{n}/regenerate` takes an optional `{ "image_prompt": "…" }` (1–1000
  characters after trimming) and answers `202` with the job, now `queued`, with its steps from
  `keyframes` on (every node after the script) `pending`. With a prompt the scene is redrawn from it; without one, or with the
  same prompt, it is drawn again with a new seed ([resume](pipeline.md#resume)). The worker then
  redoes only that scene and the final video. `409` if the job is not `done` or `failed`, or has no
  script yet; `404` if the scene number is out of range; `422` for an empty or too long prompt.
- The event stream sends `event: step` with a Step, `event: node` with a Node, `event: scene` with
  a Scene and `event: job` with `{ status, video }`. The web app reads `step`; `node` is for
  clients that show the whole graph. A `scene` event follows each keyframe being written, rewritten or
  deleted and each prompt change. On connect it first sends every step, every scene and the job's
  current state, so a client that reloads or reconnects catches up. After a `job` event with `done` or `failed` the server ends the stream
  and the client closes it, so the browser does not reconnect.
