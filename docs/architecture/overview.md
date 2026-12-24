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
   ├─► local providers: Ollama, mflux, Depth Anything, Kokoro, mlx-whisper, LTX-2.3, ffmpeg
   ├─► cloud providers (opt-in): ElevenLabs; fal and Replicate are fixture-tested only
   ├─► jobs/<job-id>/<step>/  artifacts on disk
   └─► notifications (opt-in): webhook, macOS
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
   [cache](pipeline.md#cache) hits, loads the node's model, processes every scene (storing the count after each), writes
   artifacts, unloads the model and records time and peak memory.
4. The API streams node and step changes to the client over SSE.
5. After assembly the job is `done` and the video is served from `jobs/<job-id>/assemble/`. A job
   that ends `done` or `failed`, or stops `waiting` at a [review](pipeline.md#review), sends a
   [notification](#notifications) if one is configured.
6. Regenerating a scene resets that scene's outputs in the affected steps and re-queues the job;
   resume skips everything else. [Running again from a step](pipeline.md#run-again-from-a-step) does
   the same with that step and every step after it.

Several topics can be queued at once. They are ordinary jobs that share nothing: the worker takes
them one after another in the order they were given. A job that fails, or waits for a review, ends
its turn and the next one starts. macOS puts an idle Mac to sleep, and the worker with it; for a
long queue start Reelforge with `caffeinate -i bun run start` and leave the lid open.

## Statuses

| Entity | Statuses |
| --- | --- |
| Job | `queued` → `running` → `done` \| `failed`; `running` → `waiting` → `queued` at a [review](pipeline.md#review) |
| Step (a node run) | `pending` → `running` → `done` \| `failed` \| `skipped`; a review `pending` → `waiting` → `pending` |

A failed step keeps its error message; restarting the job resumes from that step. A `waiting` job
holds no model and the worker goes on to the next job; approving the script queues it again.

SQLite (`reelforge/core/database.py`, `jobs/reelforge.db`; the job queries are `reelforge/modules/jobs/infra/sqlite.py`) has four tables: `workflows` (each
definition a job ran, once, its id a hash of its JSON), `jobs` (topic, providers, `workflow_id`,
status), `node_runs` (one row per node of a job's workflow, in scheduler order) and
`saved_workflows` (the user's workflows by name). A job keeps its own copy, so changing or deleting a
saved workflow leaves its jobs as they were. A database from before
workflows is migrated when opened: its `steps` rows become node runs, and its jobs, with no
`workflow_id`, run the template. A database from before the review step gets the `waiting` status
when opened: SQLite cannot change a CHECK constraint, so `jobs` and `node_runs` are copied into
tables made from the current schema, row for row.

## Notifications

When a job ends or stops at a review, the worker sends one event through every channel the environment turns on
(`reelforge/modules/notifications/`). Like the [keys](providers.md#keys), the variables come from the worker's
environment; `.env.example` lists them. Sending runs in the background: a slow, failing or
unreachable channel is logged by the worker and never fails the job or holds up the next one.

| Variable | Effect |
| --- | --- |
| `REELFORGE_WEBHOOK_URL` | POST each event as JSON to this URL |
| `REELFORGE_WEBHOOK_SECRET` | Optional: sign the body (see below) |
| `REELFORGE_MACOS_NOTIFY` | `1` shows a macOS notification (`osascript`); ignored on other systems |

The events are `job.done`, `job.failed` and `job.waiting` (the script waits for the user's
review; the macOS notification says "the script needs your review"). The webhook times out after 5 s and retries a
connection error, `408`, `429` or `5xx` twice, 1 s and 2 s apart; after that the event is dropped.
The body is one JSON object; a field is `null` when it is not known:

```json
{
  "event": "job.done",
  "job_id": "3f1c…",
  "topic": "Why octopuses have three hearts",
  "status": "done",
  "failed_step": null,
  "error": null,
  "video_path": "/Users/me/reelforge/jobs/3f1c…/assemble/final.mp4",
  "video_url": "/api/jobs/3f1c…/files/assemble/final.mp4",
  "seconds": 312.4,
  "peak_memory_mb": 9120
}
```

| Field | Meaning |
| --- | --- |
| `event`, `status` | `job.done` / `done`, `job.failed` / `failed` or `job.waiting` / `waiting` |
| `failed_step`, `error` | The failed step and its one-line error; `null` for `done` |
| `video_path` | Absolute path of the final MP4 on the worker's disk; `null` unless `done` |
| `video_url` | The same file through the [API](#http-and-sse-api), relative to its origin |
| `seconds` | Sum of the recorded step times, earlier runs of a retried job included |
| `peak_memory_mb` | The highest peak of any step |

With a secret, the request carries `X-Reelforge-Signature: sha256=<hex>`, the HMAC-SHA256 of the
raw request body keyed with the secret. Verify it on the raw bytes before parsing, with a
constant-time comparison:

```python
expected = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
valid = hmac.compare_digest(expected, request.headers["X-Reelforge-Signature"])
```

**n8n.** Add a *Webhook* trigger node with method `POST`, a path such as `reelforge` and
*Respond* set to *Immediately*, and set `REELFORGE_WEBHOOK_URL` to its production URL
(`http://localhost:5678/webhook/reelforge` for a local n8n). The event arrives as
`{{ $json.body }}`: an *If* node on `{{ $json.body.status }}` equals `done` routes finished videos
to the next node (upload `video_path`, post to a chat) and failures to an alert with
`{{ $json.body.error }}`. To check the signature in n8n, turn on the Webhook node's *Raw Body*
option and compare the header with `crypto.createHmac('sha256', secret).update(raw).digest('hex')`
in a *Code* node; re-serialising the parsed JSON does not reproduce the signed bytes.

## HTTP and SSE API

All endpoints are under `/api`. Vite proxies `/api` to `127.0.0.1:8000` in development.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Liveness |
| `GET /api/jobs?limit=` | The newest jobs first, as Job summaries |
| `POST /api/jobs` | Create a job from `{ topic, providers?, workflow? }` |
| `POST /api/jobs/batch` | Queue one job per topic from `{ topics, providers?, workflow? }` |
| `GET /api/jobs/{id}` | Job, its steps and scenes |
| `GET /api/jobs/{id}/workflow` | The [workflow](pipeline.md#format) the job runs |
| `GET /api/jobs/{id}/events` | SSE stream: `step` (status, progress, timing), `node` (the same per node), `scene` (new artifact), `job` (final status) |
| `POST /api/jobs/{id}/scenes/{n}/regenerate` | Regenerate one scene, optionally with an edited prompt |
| `POST /api/jobs/{id}/retry` | Resume a failed job from the failed step |
| `POST /api/jobs/{id}/steps/{name}/rerun` | Run a finished or failed job again from one step |
| `POST /api/jobs/{id}/review` | Approve the script a waiting job's review holds; the job goes on |
| `GET /api/jobs/{id}/files/{path}` | Artifacts: keyframes, audio, the final MP4 |
| `GET /api/nodes` | The node registry: ports, params as JSON Schema, providers, and an agent's answer as JSON Schema |
| `GET /api/workflows/templates` | The built-in workflows: `[{ id, workflow }]` |
| `POST /api/workflows/check` | What a run of a `workflow.json` would meet, without running it |
| `GET /api/workflows` | The saved workflows, the last changed first: `[{ id, name, updated_at }]` |
| `POST /api/workflows` | Save a `workflow.json` as a new workflow |
| `GET /api/workflows/{id}` | A Saved workflow |
| `PUT /api/workflows/{id}` | Save a new version, or another name |
| `DELETE /api/workflows/{id}` | Delete it |
| `POST /api/workflows/import` | Check the bytes of a file and answer with its `workflow.json` |

Bodies are JSON with snake_case keys. The schemas are Pydantic models in `reelforge/modules/jobs/contracts.py`,
`reelforge/modules/saved_workflows/contracts.py` and `reelforge/modules/workflows/contracts.py` (and `JobProviders` in `reelforge/modules/jobs/domain.py`); this section is the contract, and the web client
(`apps/web/src/core/api`, `core/job-events`, `core/current-job` and `core/workflow-draft`) and its dev mock (`apps/web/dev/mock-api.ts`) follow it.

| Shape | Fields |
| --- | --- |
| Job | `id`, `topic`, `status` (job status), `steps` (every node but `topic`, in [scheduler order](pipeline.md#scheduler); the template's seven), `scenes`, `video` (path under `files/` of the last node with a Video output, e.g. `assemble/final.mp4`, or `null` until `done`) |
| Job summary | `id`, `topic`, `status`, `video` (as in Job), `created_at` (UTC, ISO 8601) |
| Scene | `number` (from 1), `narration`, `image_prompt`, `keyframe` (path under `files/`, e.g. `keyframes/scene-01.png`, or `null` until drawn), `keyframe_version` (an integer that changes whenever the keyframe file is rewritten, `null` without a keyframe) |
| Step | `name` (the node id), `status` (step status), `scenes_done` (updated after every scene while the step runs), `scenes_total` (`null` for nodes that are not per scene), `seconds` and `peak_memory_mb` (`null` until measured; in a [loop](pipeline.md#loops), the sum of its rounds and the highest peak), `error` (`null` unless `failed`), `round` (in a loop, the round running or, once it ended, how many ran; `null` outside one) |
| Node | `id`, `type`, and the Step fields after `name`; the `topic` node included |
| Node type | `type`, `title`, `description`, `inputs`, `outputs` and `loop_inputs` (port name → port type; a loop input takes only an edge back from a critic), `params` (JSON Schema), `providers` (`id`, `title`, `local`, `key`: the env variable a cloud one needs, `available`: local or its key set, `live`: a cloud one really called, not only [tested on recorded responses](providers.md#provider-status)) |
| Workflow check | `problems` (every broken rule: `message`, `node` and, for an input with no edge, `port`; both can be `null`), `peak` (`node` and `gb` of the heaviest [measured](../engineering/benchmarks.md#peak-memory-by-step) step, or `null`), `limit_gb`, `unmeasured` (nodes with no measurement), `unused` (nodes whose output no node takes and that is not a video) |
| Saved workflow | `id`, `name` (as in the workflow), `updated_at` (UTC, ISO 8601), `workflow` |

- `POST /api/jobs` takes `{ "topic": "…", "providers": { "voice": "kokoro" } }` and answers `201`
  with the job. The topic is 1–200 characters after trimming. `providers` is optional and only
  the voice is selectable: `kokoro` (default) or `elevenlabs`, which needs `ELEVENLABS_API_KEY`
  ([keys](providers.md#keys)). The choice is stored with the job and set on every `voice` node, so a
  retry uses the same voice. `workflow` is an optional `workflow.json`; its `topic` nodes get the
  job's topic. A workflow that does not [validate](pipeline.md#format), including a cloud provider
  whose key is not set, answers `422` with one line.
- `POST /api/jobs/batch` takes 1–20 `topics`, each under the rules of a single topic, and one
  `providers` and `workflow` for all of them. It answers `201` with their Job summaries in the given
  order. If a topic or the workflow is refused, no job is created.
- `POST /api/workflows/check` takes a `workflow.json`, finished or not, and answers `200` with a
  Workflow check. The rules are the ones `POST /api/jobs` applies. It stores nothing. A body that
  is not a workflow at all answers `422`.
- `POST /api/workflows` answers `201`, `PUT` `200`, both with the Saved workflow. The workflow
  [may be unfinished](pipeline.md#format). Names are unique whatever their case, and the template's
  name is taken: `POST` adds a number to a taken name ("Reel 2"), so it never replaces anything, and
  `PUT` answers `409`. `DELETE` answers `204`.
- `POST /api/workflows/import` takes the file as the raw body and stores nothing. A file over 256 KB
  answers `413`, a bad one `422`, each with one line for people: not a workflow, made by a newer
  Reelforge, or with a step or model this version does not have.
- `GET /api/jobs` takes `limit`, 1–100 (default 20), and answers with Job summaries, newest first.
  A summary leaves out steps and scenes, which `GET /api/jobs/{id}` gives.
- `GET /api/jobs/{id}/workflow` answers with the workflow as the worker builds it: the job's topic and
  voice are applied. `409` with one line if it names a cloud provider whose key is no longer set.
- `POST /api/jobs/{id}/retry` answers `202` with the job, now `queued`, or `409` if the job is not
  `failed`.
- `POST /api/jobs/{id}/steps/{name}/rerun` answers `202` with the job, now `queued`, with that step
  and every step after it `pending` and their files deleted
  ([what is redone](pipeline.md#run-again-from-a-step)). `409` if the job is not `done` or `failed`,
  or if its `metrics.json` is damaged, and then nothing is deleted; `404` if the workflow has no such
  step. The topic is not a step.
- `POST /api/jobs/{id}/review` approves the script as it is now ([review](pipeline.md#review)) and
  answers `202` with the job, now `queued`, its review `pending`; `409` if the job is not `waiting`.
- `GET /api/jobs/{id}/files/{path}` serves a file inside the job's folder; a missing file or a path
  that leads outside the folder answers `404`. Files are sent with `Cache-Control: no-cache`,
  because regenerating a scene rewrites files under the same name, such as `assemble/final.mp4`.
- A step's `error` is one line for people: what happened and one way forward ("Ollama is not
  running. Start it and press Retry."). Unexpected failures get a generic line; tracebacks go to
  the API log, never to the client.
- An error response has the status code and a body worded the same way:
  `{ "code": "…", "message": "…" }` (`ApiError`, docs/engineering/BACKEND.md › Errors). The codes are
  the `ErrorCode` values in `reelforge/core/api_error.py`; each endpoint's errors are listed in its
  OpenAPI `responses`. A rejected request (`422`) has the code `request_not_valid` and one line, not
  a list. No endpoint answers `{ "detail": "…" }`: `POST /api/workflows/import` answers
  `workflow_file_too_large` (`413`) or `workflow_file_not_valid` (`422`).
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
  current state, so a client that reloads or reconnects catches up. After a `job` event with `done`, `failed` or `waiting` the server ends the stream
  and the client closes it, so the browser does not reconnect.

## MCP server

`reelforge-mcp` lets other agents (Claude Code, Claude Desktop, n8n's MCP client) start and follow
jobs. It is a stdio [MCP](https://modelcontextprotocol.io) server built on the official Python SDK
(`mcp` 2.x) in `reelforge/modules/mcp/`, started by `reelforge/mcp_server.py`. It only calls the [HTTP API](#http-and-sse-api) and
imports nothing from the pipeline or the queue, so the API and the worker must be running
(`bun run start`). Editing workflows over MCP is not built.

| Tool | Arguments | What it does |
| --- | --- | --- |
| `create_job` | `topic`, `voice?` (`kokoro` or `elevenlabs`) | `POST /api/jobs`; returns the Job, `queued` |
| `get_job` | `job_id` | `GET /api/jobs/{id}`; the Job with its steps and scenes |
| `list_jobs` | `limit?` (1–100, default 20) | `GET /api/jobs`; `{ jobs: [Job summary] }` |
| `retry_job` | `job_id` | `POST /api/jobs/{id}/retry`; a `failed` job resumes at its failed step |
| `approve_script` | `job_id` | `POST /api/jobs/{id}/review`; a `waiting` job goes on with its script |
| `regenerate_scene` | `job_id`, `scene`, `image_prompt?` | `POST /api/jobs/{id}/scenes/{n}/regenerate` |
| `wait_for_job` | `job_id`, `timeout_seconds?` (0–3600, default 600) | Polls every 5 s until `done`, `failed` or `waiting`; returns the Job plus `timed_out` |
| `get_video` | `job_id` | For a `done` job: `{ job_id, path, url }` of `final.mp4` |

- An API error reaches the agent as a tool error with the API's `message`; an unreachable API gets a
  line that says to start it.
- `get_video` gives `path` only if the file is on this machine under the job folder (`--jobs`);
  `url` serves it from the API.
- The tool descriptions and the server's instructions tell an agent the order of calls: create,
  wait, then get the video; on failure, read the step's `error`, fix it, retry; on `waiting`, show
  the user the scenes and approve only when they agree.

Options, each with an environment variable:

| Option | Variable | Default |
| --- | --- | --- |
| `--api-url` | `REELFORGE_API_URL` | `http://127.0.0.1:8000` |
| `--jobs` | `REELFORGE_JOBS` | `apps/api/jobs` in this checkout, where `bun run start` keeps jobs |

After `uv sync --all-packages`, the command is `.venv/bin/reelforge-mcp` in the repository. Give
clients its absolute path, because they start it from another folder and may not have `uv` on
their `PATH`. In Claude Code:

```bash
claude mcp add reelforge -- /path/to/reelforge/.venv/bin/reelforge-mcp
```

In Claude Desktop, add it to `claude_desktop_config.json` (Settings › Developer › Edit Config) and
restart the app:

```json
{
  "mcpServers": {
    "reelforge": {
      "command": "/path/to/reelforge/.venv/bin/reelforge-mcp",
      "env": { "REELFORGE_API_URL": "http://127.0.0.1:8000" }
    }
  }
}
```
