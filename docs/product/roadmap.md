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
that is not enough, a character LoRA or a reference image. Since issue 132 every scene is drawn from
one picture of the character, because the text alone kept the look but also repeated the pose.

- **Done when:** the character is recognisable across all keyframes of one video on three test
  topics.

## Stage 7 — Cloud adapters

ElevenLabs live on the free tier; fal and Replicate adapters written from the API docs and tested
on recorded responses ([providers](../architecture/providers.md)).

- **Done when:** the voice provider switches in the job config; fal and Replicate tests pass with
  no network.

## Stage 8 — AI video for selected scenes

LTX-2.3 on MLX for scenes the script marks as `motion: video`.

- **Done when:** the time per scene is measured. If it is unacceptable, the stage stays optional
  and the README presents it as an experiment.

## Stage 9 — Portfolio packaging

- A 1–2 minute demo video: topic → steps → scene regenerated → finished video.
- A gallery of 3–5 finished videos.
- A landing page that tells the pipeline as a 3D scroll story, with a demo on recorded runs, on
  GitHub Pages.
- README with the architecture diagram, one-command start, benchmark table and provider status.
- An article: a generative video pipeline in 16 GB for $0 — what fit, what did not, and how the
  same pipeline switches to Kling or Veo through fal.

## Stage 10 — Graph engine

The fixed list of seven steps becomes a workflow: nodes with typed ports, edges and parameters in
`workflow.json`. The template "Explainer reel" is today's seven steps, so `reelforge run` and
existing jobs behave as before.

- A node registry: each node type declares its input and output types, its model or provider and
  its parameters; `GET /api/nodes` serves them with JSON Schema.
- A model-aware scheduler: topological order, heavy nodes strictly one at a time, consecutive
  nodes on the same model share one load.
- A cache keyed by node type, parameters and input hashes; it generalises resume and scene
  regeneration.
- The provider is a node parameter. A cloud provider runs only when its key is set
  ([vision](vision.md#principles)).
- **Done when:** the "Explainer reel" template produces the same video as stage 2, a changed
  parameter reruns only the nodes downstream of it, and a workflow with an untyped edge or an
  unbounded loop is rejected before it runs.

## Stage 11 — Workflow editor (done)

The web app shows the workflow as a canvas (`@xyflow/react`) and lets the user change and run it
([design](design.md#workflow-canvas)). It comes in six pull requests:

1. **Read-only canvas:** the workflow of a job, or the default one, with live status, time and peak
   memory. Needs `GET /api/jobs/{id}/workflow`.
2. **Step panel and Run:** choose a step's local or cloud model and run the changed workflow. The
   worker reports progress by scene while a step runs.
3. **Editing the graph:** add a step from the library, connect compatible ports, move, delete,
   undo, tidy up. A step says which input it misses.
4. **Checks before a run:** the API validates a workflow without running it and gives its peak
   memory (the heaviest step, from measured runs); the editor warns above the limit.
5. **Model settings:** instructions for the script and a style for the keyframes, as node params.
   An empty one leaves the [cache key](../architecture/pipeline.md#cache) as it was, so finished
   jobs are not redone.
6. **Save and share:** named workflows, sticky notes in `workflow.json`, export and import as JSON.

- **Done when:** a workflow is built and run from the canvas without touching JSON, an
  incompatible edge cannot be drawn, and a workflow exported on one Mac opens on another.
- **Not checked:** the last point ran only against a second API with a clean data folder on the same
  Mac, where the exported file opened unchanged and a job was queued with it.

## Stage 12 — Agents (done)

An Agent node (role, instructions, Ollama model, answer schema), a Critic → Writer loop with a
required round limit, and a review gate that pauses a run until the user approves the script. It
comes in four pull requests:

1. **Critic:** an Agent step that scores the script from 1 to 10 against a pass score and writes
   notes ([pipeline](../architecture/pipeline.md#agents)); the editor shows the score and the notes.
2. **Loop:** the notes go back to the script until it passes or `max_rounds` is reached
   ([pipeline](../architecture/pipeline.md#loops)); the checks before a run accept the loop, and the
   canvas draws it as "Up to 3 rounds".
3. **Review:** a step that pauses the job until the user approves the script, and resumes it after
   a restart ([pipeline](../architecture/pipeline.md#review)); the editor, the webhook, macOS and
   the MCP server say it waits, and the user approves from the job screen or over MCP.
4. **Template:** "Explainer with critic" (topic → script ⇄ critic, up to 3 rounds → review → the
   usual steps), opened from the Workflows dialog beside the built-in Explainer reel. Its critic
   has a pass score of 9, so the script goes back with the critic's notes until it scores 9 or
   the rounds run out; the notes drive the rewrite, and the score is not yet a reliable signal
   ([critic scores](../engineering/benchmarks.md#critic-scores)).

- **Done when:** the "Explainer with critic" template runs end to end, the loop stops at its
  limit, and a paused run resumes after approval.
  - The template ran end to end through the API and the worker, then with a pass score of 8: its
    loop passed in round 1, the job waited at the review, was approved and made a 41 s video
    ([benchmarks](../engineering/benchmarks.md#peak-memory-by-step)). With the pass score of 9 its
    loop ran all 3 rounds through the engine
    ([critic scores](../engineering/benchmarks.md#critic-scores)).
  - The loop stopped at its limit in the run of pull request 2 (three rounds of 8 against a pass
    score of 9; the best round kept).
  - A paused run resumed after approval in the run of pull request 3, across a restart of the API
    and the worker, approved over MCP.
- **Frame critic:** a step added after the stage judges the keyframes and has only the weak ones
  drawn again ([pipeline](../architecture/pipeline.md#frame-critic),
  [benchmarks](../engineering/benchmarks.md#frame-critic)).
- **Critic:** on four topics its score was 8 in every round, whether the script changed or not;
  its notes are specific and the writer acts on some of them. A prompt that ties the score to the
  notes did not clearly help, so the prompt is unchanged
  ([benchmarks](../engineering/benchmarks.md#critic-scores)).
- **Not checked:** a job stopped in the middle of a loop and resumed, and a workflow with two
  Review steps, ran only in tests.

## Stage 13 — Runs

The run view is the same graph with live node status and a This Mac panel (memory, loaded model,
log). Run again from a chosen node or one scene; templates; a batch of topics queued for the
night.

- **Built:** live status, one scene and the templates came with stages 11 and 12. Run again from a
  step ([pipeline](../architecture/pipeline.md#run-again-from-a-step)), several topics at once and
  the list of videos came with this stage.
  Measured on an M1 Pro with 16 GB: three topics finished unattended in 27 min 19 s; a rerun from
  the voice took 1 min 20 s and one from the keyframes 9 min 35 s, with the other steps skipped.
- **Next:** the This Mac panel, in a pull request of its own.

- **Done when:** a run restarted from a node skips everything upstream through the cache, and a
  batch of three topics finishes unattended.

## Stage 14 — Integrations

Other tools and agents drive Reelforge from outside. Version 1 uses only the job API, so it ships
alongside stage 10.

- An MCP server (stdio) over the HTTP API: create, follow, retry and regenerate jobs, return the
  video. Workflow tools follow stage 10.
- Notifications when a job ends: a signed webhook (also the bridge into n8n) and a macOS
  notification; later a Notify node in the graph.
- **Done when:** an MCP client creates a job and receives the video path, and a webhook receiver
  gets the signed payload when the job ends.
