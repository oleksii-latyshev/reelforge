# Pipeline

Seven steps turn a topic into a video. Each step is a node of a [workflow](#workflows): it runs
over all scenes, then hands its outputs to the next nodes through files in its own folder of
`jobs/<job-id>/`. The built-in template `explainer-reel` is exactly the seven steps below.

## Steps

| # | Step | Input | Output | Default model | Why it is needed |
| --- | --- | --- | --- | --- | --- |
| 1 | `script` | Topic | `script.json`: character, scenes (narration, image prompt, motion type) | Ollama, Qwen3 8B (Q4_K_M) | Every later step works from this one file |
| 2 | `keyframes` | Image prompts + character | One picture of the character, one 576×1024 PNG per scene | mflux, FLUX.2 klein 4B, 4-bit | Drawn from one picture, the character looks the same while its pose and place change |
| 3 | `depth` | Keyframes | One depth map per scene | Depth Anything V2 Small | A flat picture can then move like a filmed shot |
| 4 | `voice` | Narration per scene | One WAV per scene, one call per scene | Kokoro | Its length decides how long each clip lasts |
| 5 | `subtitles` | Voice WAVs | Word timings per scene | mlx-whisper | The script knows the words but not when they are spoken |
| 6 | `motion` | Keyframe + depth map + voice WAV length | One 1080×1920 clip per scene, as long as its WAV | Depth parallax rendered with ffmpeg; LTX-2.3 for `motion: video` scenes | Turns pictures into clips in seconds, where a video model takes minutes per clip |
| 7 | `assemble` | Clips, WAVs, timings | `final.mp4`, 1080×1920 | ffmpeg; captions drawn with Pillow | Makes the finished video |

Models, quantisation and keyframe resolution follow the stage 1
[benchmarks](../engineering/benchmarks.md) ([decisions](../decisions.md)). Provider alternatives
per step are in [providers](providers.md).

### Script format

`script.json` is the only hand-editable artifact; every later step derives from it.

```json
{
  "topic": "Why octopuses have three hearts",
  "character": "a small orange cartoon octopus with large round eyes",
  "style": "soft 3D illustration, warm light",
  "scenes": [
    { "narration": "…", "image_prompt": "…", "motion": "parallax", "seed": 42 }
  ]
}
```

`motion` is `parallax` (default) or `video` (stage 8). `seed` is the keyframe's seed
([Keyframes](#keyframes)); it is optional and defaults to 42, so a script without it still loads.
The exact schema is the `Script` model in `apps/api/reelforge/modules/steps/domain/script.py`.

The step asks the LLM for `character`, `style` and 6–8 scenes of `narration`, `shot` and `image_prompt`,
using Ollama structured output with the model's JSON schema; `topic`, `motion: parallax` and `seed:
42` are filled in by the step, never written by the model. The prompt asks for a `character` of
15–30 words that lists only what can be seen (kind, colours, clothing, one distinctive detail) and
for each `image_prompt` to show the character, named only by its kind, so the keyframes repeat one
exact description.

The model also directs the camera: each scene has a `shot` from a fixed list (extreme wide, wide, low
angle, overhead, side view, close-up). Its `image_prompt` tells that scene's narration to a viewer
without sound: first the event the narration is about, done by the character or happening to it, then
the place where it happens. A character that only sits, stands, looks or rests is ruled out in the
prompt, not checked by the step ([measured](../engineering/benchmarks.md#image-prompts-and-the-narration)). The step puts the shot at the start of the image prompt (`Close-up: the octopus
…`), so the script format has no field for it and an edited prompt can change it. An answer is
rejected when two scenes in a row have the same shot or fewer than four shots are used. The code is
`apps/api/reelforge/modules/steps/domain/shots.py`.

Each narration is 90–130 characters, a limit in the schema that Ollama enforces
while the model writes; Qwen3 8B ignores word counts in the prompt. The limit can cut a narration in
mid-sentence: the unfinished tail is dropped, and a narration without one whole sentence is
rejected. Thinking is off (`think: false`). An answer is also rejected when it is not valid JSON,
has fewer than 6 or more than 8 scenes, or its narration would not take 30–45 s to speak at Kokoro's
measured 3.0 words a second (90–135 words in total; [benchmarks](../engineering/benchmarks.md)). A
rejected answer is retried with the answer and the reason, up to 3 attempts; then the step fails
with the last reason. The model is unloaded (`keep_alive: 0`) when the step ends, also on failure.

The node's `instructions` param is the user's own text. It goes after Reelforge's rules in the
system prompt, in every attempt, and the model is told to follow it only as far as the rules hold.
The schema and the length check stay, so instructions cannot change the number of scenes or the
length of the video.

### Keyframes

The `keyframes` step draws one 576×1024 PNG per scene into `keyframes/scene-NN.png`. The prompt is
`<character>. <image_prompt>. <style>, vertical composition.`, so every keyframe repeats the same
character and style. The style is the script's unless the node's `style` param has one. Depth
parallax only moves the keyframe, so the clips keep that style; LTX-2.3 still names the script's
style in its own prompt. Every scene uses its own `seed`, 42 unless it was regenerated without a new
prompt ([Resume](#resume)); the same starting noise keeps the character's look closer across scenes
and makes the same script draw the same pictures.

With a provider that draws from a reference (`draws_from_reference` in `PROVIDERS`; today only the
default, FLUX.2 klein), the step first draws the character alone on a plain background into
`keyframes/character-<hash>.png`, then draws every scene from that picture. The hash is of the
picture's prompt, so a new character or style draws it again, while a rerun and a regenerated scene
reuse it. klein's two variants, from text and from a reference, are loaded one after the other, never
together. The other providers get the text prompt alone.

A keyframe that already exists is kept, so a rerun after a crash draws only the missing ones, and when none is missing the model is not loaded. The
mflux provider loads FLUX.1 schnell once, encodes every prompt first, then lets mflux's low-RAM
settings drop the text encoders before drawing; the model is unloaded when the step ends, also on
failure. The code is `apps/api/reelforge/modules/steps/service/keyframes.py`.

### Depth and motion

`depth` writes an 8-bit greyscale PNG per keyframe at the keyframe's size, nearer is brighter,
stretched to 0–255.

`motion` runs after `voice` because a clip lasts exactly as long as its scene's WAV, rounded up to
whole frames at 30 fps. It upscales the keyframe to 1080×1920 and warps it by its blurred depth map
(ffmpeg `displace`), so near things move further than far ones; the warp grows from nothing over
the clip. A camera move runs on top, eased in and out:

| Scene | Move |
| --- | --- |
| 1, 3, 5, … | Push-in: the frame grows 12 %, near things spread out from the centre faster |
| 2, 6, … | Pan right across a window 1/1.15 of the frame; near things overtake the background |
| 4, 8, … | Pan left, the same way |

The filter graph is built in `apps/api/reelforge/modules/providers/infra/local/parallax.py`.

A scene marked `motion: video` gets generated motion from LTX-2.3 (22B, distilled, 4-bit) through
[ltx-2-mlx](https://github.com/dgrauet/ltx-2-mlx). It is off unless the run asks for it
(`reelforge run --video`); without it, such a scene fails the step. The scene's keyframe is the
clip's first frame, so the prompt names only the style, the character and one calm action under a
still camera (`modules/workflows/infra/video_prompts.py`). The scene's image prompt is left out:
its pose reads as a second action, and several actions in one clip break the character up.

`modules/providers/infra/local/ltx_engine.py` keeps one model in memory at a time. Gemma 3 12B
reads the prompts of all video scenes and leaves memory, then the connector (6.3 GB) turns its
output into the video model's input and leaves too. The video model streams its blocks from disk
for every clip. Its low-memory settings last only while it works, so they do not slow the models
of later steps.

The model renders 512×896 at 24 fps for the whole length of the scene, up to 193 frames (8 s), in
steps of 8 frames plus 1. ffmpeg scales the clip to 1080×1920 at 30 fps and cuts it to the scene's
length. Only a scene longer than 8 s is slowed down to fit, at most 1.5×, and then holds its last
frame. Time and memory are in the [benchmarks](../engineering/benchmarks.md#ltx-23).

### Voice

The `voice` step speaks each scene's `narration` into `voice/scene-NN.wav`, one Kokoro call per
scene (Kokoro's memory grows with the length of one call). Kokoro runs through mlx-audio with the
benchmarked model `mlx-community/Kokoro-82M-bf16`, voice `af_heart`, American English, speed 1.0.
Each file is a standard mono 16-bit PCM WAV at Kokoro's 24 kHz, readable with Python's `wave`
module. The model loads on the first scene and is unloaded when the step ends, also on failure.
The code is `apps/api/reelforge/modules/steps/service/voice.py`.

### Subtitles format

The `subtitles` step transcribes each `voice/scene-NN.wav` with mlx-whisper
(`mlx-community/whisper-large-v3-turbo`, English, word timestamps; it reads audio with `ffmpeg`)
and writes `subtitles/scene-NN.json`, which `assemble` reads:

```json
{
  "words": [
    { "text": "Octopuses", "start": 0.0, "end": 0.62 },
    { "text": "have", "start": 0.62, "end": 0.8 }
  ]
}
```

`start` and `end` are seconds from the start of that scene's WAV, not of the video. `text` is
the narration's own word, with its punctuation; Whisper gives only the times. A word both have keeps
Whisper's time. Where they differ (a misheard, split or joined word), the script's words share the
time of what was heard there, by length, and a word Whisper missed shares its neighbour's
(`modules/steps/domain/alignment.py`). The step
checks that every scene's WAV exists before loading the model, and unloads it when the step ends,
also on failure. The exact schema is the `Subtitles` model in
`apps/api/reelforge/modules/steps/service/subtitles.py`.

### Assemble

`assemble` joins every scene's `motion/scene-NN.mp4` and `voice/scene-NN.wav` with ffmpeg's
`concat` filter into `assemble/final.mp4`: 1080×1920, 30 fps, H.264 and AAC stereo at 48 kHz. A
clip of another size is scaled to fit and padded. A scene lasts as long as its longer stream; a
WAV shorter than its clip is padded with silence.

Captions are burned in from `subtitles/scene-NN.json`, shifted by the scenes before them. A
caption holds up to 3 words and ends early after punctuation; it stays until the next caption
starts, and a scene's last caption stays 0.4 s after its last word, within the scene. Each is
white bold text with a black outline, centred at 70 % of the height, wrapped to 88 % of the
width. Pillow draws each caption into a transparent PNG and ffmpeg's `overlay` shows it at its
time: Homebrew's ffmpeg has neither the `subtitles` filter (libass) nor `drawtext` (freetype).
The code is `apps/api/reelforge/modules/steps/service/assemble.py`.

### Running every step

`reelforge run "<topic>"` (`apps/api/reelforge/cli.py`) runs the `explainer-reel` template in
`jobs/<date-time>/` (or `--job-dir`), printing each node as it starts and its wall time and peak
memory when it ends. `--workflow <file>` runs another `workflow.json` instead. The
[model manager](#model-manager) loads and unloads each node's model; providers are imported only
when their node runs. A failed node prints its message and the command exits with status 1.

`reelforge run --job-dir <dir>` without a topic resumes that job with the workflow it ran
(`<dir>/workflow.json`; a folder from before workflows runs the template, its topic read from
`script/script.json`); with a topic and an existing folder it resumes as well.
`reelforge regenerate <dir> --scene N` redoes scene *N* and the final video. Both follow
[Resume](#resume), and both take `--video` for scenes marked `video`; without it a job keeps the
setting it ran with.

## Workflows

Code: `apps/api/reelforge/modules/workflows/` (`domain/`: the graph and the node types;
`service/`: the engine, cache and loops). The built-in templates are in
`modules/workflows/infra/templates/`: `explainer-reel.json`, the default, and
`explainer-with-critic.json`, which adds a critic that sends the script back up to 3 times
([loops](#loops)) and a [review](#review) before the steps that read the script;
`explainer-with-frame-critic.json` adds a critic that has weak keyframes drawn again
([frame critic](#frame-critic)); `explainer-with-both-critics.json` has both critics and the review,
with notes on the canvas that explain the steps.

### Format

`workflow.json` is validated by the Pydantic model `Workflow`:

```json
{
  "version": 1,
  "name": "Explainer reel",
  "nodes": [
    { "id": "script", "type": "script", "params": { "provider": "ollama" }, "position": { "x": 240, "y": 200 } }
  ],
  "edges": [{ "from": "script.script", "to": "keyframes.script" }],
  "notes": [{ "id": "note-1", "text": "Slowest step", "position": { "x": 0, "y": 460 } }]
}
```

- A node's `id` is its folder in the job: lower case, digits and hyphens, unique. `params` are
  checked against its type and stored with every default filled in. `position` is for the canvas.
- An edge joins an output port to an input port, each written `node.port`. Both ports must have
  the same type. Every input port has exactly one edge into it.
- An edge may carry `max_rounds` (1–100) only if it closes a [loop](#loops): from a critic's
  `notes` back to the loop input `notes` of the step that critic judges: a script, or the keyframes
  drawn from the script the critic also reads. A loop input takes only
  such an edge and may stay unconnected. Any other loop is rejected.
- `notes` are texts on the canvas, up to 1000 characters each. A run, the cache and the checks never
  read them. A file without `notes` is valid.
- A validation error is one line naming the node, port or edge and what to change.

A workflow that is saved or imported (`modules/workflows/service/share.py`) may be unfinished: an input with no edge
or a cloud provider without its key is accepted and shown on the canvas. A step, provider or param
this version does not know is refused, as is a file over 256 KB, 100 steps, 500 edges or 100 notes,
or with a higher `version`. Because a param nobody knows is refused, a file has no place for a key
or a local path. The web app leaves the topic out when it saves or exports.

Port types: `Topic`, `Script`, `Notes`, `Verdicts`, `Images`, `Depth`, `Audio`, `Words`, `Clips`, `Video`. A
port's value is the folder of the node that writes it: `Images`, `Depth`, `Audio`, `Words` and
`Clips` hold one `scene-NN.*` file per scene; `Topic` is `topic.txt`, `Script` is `script.json`,
`Notes` and `Verdicts` are `answer.json`, `Video` is `final.mp4`.

### Nodes

The registry (`domain/node_types.py`, served by `GET /api/nodes`) declares for each node type its
ports, its params as a Pydantic model, and the model it loads; it imports no provider and no step.
The binding of a node type to its step (`service/runners.py`) and of a provider id to its adapter
(`infra/providers.py`) is wiring outside the domain. The provider is a param, local by default;
the choices are in [providers](providers.md#interfaces-and-implementations).

| Type | Inputs | Output | Params |
| --- | --- | --- | --- |
| `topic` | — | `topic` Topic | `text`: the topic, set from the job |
| `script` | `topic` Topic; loop input `notes` Notes | `script` Script | `provider`: `ollama`; `instructions`: up to 1000 characters, empty by default |
| `review` | `script` Script | `script` Script | — |
| `agent` | `script` Script | `notes` Notes | `role`: `critic`; `provider`: `ollama`; `instructions`: up to 1000 characters, empty by default; `pass_score`: 1–10, default 8 |
| `keyframes` | `script` Script; loop input `notes` Verdicts | `images` Images | `provider`: `flux2-klein`, `mflux`, `fal-flux`, `replicate-flux`; `style`: up to 200 characters, empty uses the script's |
| `frame-critic` | `script`, `images` | `notes` Verdicts | `provider`: `qwen3-vl` |
| `depth` | `script`, `images` | `depth` Depth | `provider`: `depth-anything` |
| `voice` | `script` | `audio` Audio | `provider`: `kokoro`, `elevenlabs` |
| `subtitles` | `script`, `audio` | `words` Words | `provider`: `whisper` |
| `motion` | `script`, `images`, `depth`, `audio` | `clips` Clips | `provider`: `parallax`, `fal-kling`, `fal-veo`, `replicate-kling`; `video`: LTX-2.3 for `motion: video` scenes |
| `assemble` | `script`, `clips`, `audio`, `words` | `video` Video | — |

`topic` is the workflow's input: the job's topic is written into its `text` when the job runs, and
the job's steps list every node but this one.

### Agents

An `agent` node is a language model with a role that reads the script and answers in a fixed shape;
the shape is served as `answer` (JSON Schema) by `GET /api/nodes` and passed to Ollama as `format`.
Code: `modules/steps/service/agent.py`. The one role, `critic`, checks the script against Reelforge's rules and
the user's instructions and writes `answer.json`:

| Field | Meaning |
| --- | --- |
| `score` | 1–10, added up by the step: 10 less the chance of each fault below, rounded |
| `weakest_scene` | The scene with the most faults, from the same checks |
| `problems` | The checks that failed (a fault more likely than not): `scene`, `null` for the whole script, and `text`. Answers written before the checks have none |
| `notes` | Up to 600 characters on what to change, most important first, from the model |
| `pass_score`, `passed` | Set by the step: the node's `pass_score` and whether `score` reaches it |

The model does not choose the score. The step asks it yes-or-no questions about the narration
(`modules/steps/domain/checks.py`) and reads how likely it finds "yes", not the text, so the same
narration always gets the same score:

| Asked about | Questions |
| --- | --- |
| Every scene | Is anything wrong? Does it help to explain the topic? From scene 2: does it only repeat an earlier scene? |
| The first scene | Would a viewer stop? Does it open with something surprising? |
| The last scene | Does it answer the topic? Is it more memorable than a general statement? |
| The whole script | Does it follow the user's instructions? Only when the node has some; this question also shows the image prompts |

The other questions do not see the image prompts, so a picture that does not fit its narration costs
nothing. The model then writes the notes from the failed checks. Notes that do not fit the schema are
asked again with the reason, three times at most, as the script step does. How often the score is
right is measured in the [benchmarks](../engineering/benchmarks.md#critic-scores). The critic loads the same Ollama model as the script, so right after it the two share one
load.

### Loops

An edge `critic.notes → script.notes` with `max_rounds` makes the script and its critic a loop
(`service/loops.py` › `run_loop`, `infra/rounds.py`). The engine runs the script, then the
critic, round after round, and stops at the first round that passes or after `max_rounds`,
whichever comes first. From round 2 the script step gets its previous script and the critic's score
and notes in the prompt; Reelforge's rules, the user's instructions and the schema hold every round.
Both steps keep one Ollama load across the rounds.

If a round passes, its script goes on. If none does, the round with the best score goes on, the
later one on a tie ([decisions](../decisions.md)). Its script is put back in `script.json` and its
answer in `answer.json`, so the steps after the loop see the kept round.

| File, in the critic's folder | Content |
| --- | --- |
| `rounds/NN.json` | One finished round: `script`, `answer`, and `metrics` (seconds and peak bytes of both steps) |
| `loop.json` | `key`, `max_rounds`, `scores` of every round, `ended` (`passed` or `limit`, `null` while it runs) and `kept` (the round that goes on) |

The loop is cached as one unit. Its key is the types and params of both steps, `max_rounds` and the
hashes of the script's other inputs. A loop that ended under the key it has now, with `script.json`
and `answer.json` in place, is skipped. Otherwise the rounds recorded under that key are kept and the
loop goes on from the next round, so a job stopped in round 2 starts round 2 again, not round 1; a
changed key deletes the rounds and starts over. In `metrics.json` and the job, each of the two steps
has the sum of its rounds' times and the highest peak; the job's step also has `round`. Regenerating
a scene edits the kept script and leaves the loop finished, so the critic does not rewrite it.

### Frame critic

A `frame-critic` node looks at every keyframe with Qwen3-VL 8B in Ollama
(`ollama pull qwen3-vl:8b-instruct-q4_K_M`, 6.2 GB). Code: `modules/steps/service/frame_critic.py`,
the questions in `modules/steps/domain/frames.py`. It asks up to three yes-or-no questions per frame
and reads how likely the model finds each answer, not the text:

| Field per frame in `answer.json` | Question |
| --- | --- |
| `broken_anatomy` | Is the character's anatomy wrong or broken anywhere? |
| `misses_prompt` | Does the picture show what the image prompt asks for? (turned round) |
| `other_character` | Is it the character of `keyframes/character-<hash>.png`? (turned round; `null` without that picture) |
| `passed` | Set by the step: no fault is above 0.5 |
| `scene`, `round`, `seed` | Which drawing the verdict is about |

It does not judge the narration, and it can miss a wrong number of legs: how often it is right is
measured in the [benchmarks](../engineering/benchmarks.md#frame-critic).

Alone, the node only reports. An edge `frame-critic.notes → keyframes.notes` with `max_rounds` makes
it a loop (`service/frame_loop.py`, `infra/frame_rounds.py`) that works on scenes, not on the whole
node:

1. The keyframes step draws what is missing and the critic judges it.
2. A scene that passes is settled and is never drawn or judged again.
3. A scene that fails is drawn again from the same prompt with a new seed: its own plus 1000 for
   every round, so it never meets the seeds of [regenerated scenes](#resume).
4. At `max_rounds` the drawing with the lowest worst fault goes on, the earlier one on a tie.

klein and Qwen3-VL are loaded in turn, never together. The critic's folder keeps every judged
drawing in `rounds/NN/scene-NN.png` and the verdicts in `loop.json`, written after each frame. A
stopped job therefore goes on with the next frame, and a scene that is regenerated, or whose script
entry changed, starts again alone.

### Review

A `review` node stops the run until the user approves the script it gets (`service/review.py`, `infra/approvals.py`).
It loads no model. When the run reaches it without an approval for that script, the engine releases
the loaded model and raises `AwaitingReviewError`; the worker marks the job and the step `waiting` and
[notifies](overview.md#notifications). The waiting job holds no model and the queue goes on.

Approving (`POST /api/jobs/{id}/review`, the editor's Approve script, the MCP tool `approve_script`)
writes `<review>/approval.json` with the SHA-256 of the `script.json` it approved, and queues the
job. The run then skips every finished step, and the review copies the approved script to its own
`script.json` for the steps after it. The approval is a file, so it survives a restart of the API
and the worker. A script that changes above the review afterwards (a new round, a new topic) no
longer matches it, and the job waits again. A scene redrawn after the run is the user's own edit:
`regenerate_scene` approves the edited script, so it does not wait again.

### Scheduler

`run_workflow` runs the nodes one at a time in topological order over the edges without
`max_rounds`; a [loop](#loops) runs whole when its script's turn comes. Among the nodes that are ready, one that uses the model just scheduled comes first,
then the one declared first; for the template this is the order of the [steps](#steps). Heavy
nodes never run in parallel. Consecutive nodes that run with the same model share one load (the
[model manager](#model-manager)); a node with another model, or none, unloads it first. Before the
first node, the workflow is written to `jobs/<job-id>/workflow.json`.

### Cache

A node's cache key is a SHA-256 of its type, its params and the hash of each input folder (every
finished file's name and content). A node is skipped, without loading its model, when
`metrics.json` records it `done` under the key it has now and all its outputs exist. A per-scene
node also keeps one key per scene, from the scene's slice of each input: its entry in
`script.json` with the topic, character and style, and its `scene-NN.*` file of every per-scene
input. When the node runs again it first deletes the scenes whose key changed, then the step fills
in the missing ones. So a changed param redoes the whole node and everything after it, an edited
scene in `script.json` redoes only that scene downstream, and an unchanged node is never redone.
An empty text param is left out of the key, so adding one to a node type does not redo finished
jobs. The cache covers one job folder; jobs do not share outputs.

## Memory budget

The target machine is a MacBook M1 Pro with 16 GB of unified memory shared by the OS, the browser
and the GPU. Only one heavy model is loaded at a time; the peak of a run is the peak of its largest
step, not the sum. The limit is 11 GB peak memory per step, leaving about 5 GB for the OS and a
browser; the engine prints a warning when a step goes over it. The largest step,
`keyframes`, peaks at 8.6 GB, or 10.8 GB with FLUX.1 schnell ([benchmarks](../engineering/benchmarks.md#peak-memory-by-step)).

On another Mac the limit follows its memory. `apps/api/reelforge/core/mac.py` reads the physical
memory and the chip when the API, the worker or the CLI starts, and gives one step 70 % of the
memory, rounded down to a whole GB: 11 GB of 16. The check before a run, the warning,
`metrics.json` and the app all use that one number. Where the memory cannot be read (Linux, CI),
the values are those of a 16 GB Mac.

The image models follow the same number, and only where a low-memory setting costs something
([measured](../engineering/benchmarks.md#low-memory-settings)):

| Setting | On which Macs | Why |
| --- | --- | --- |
| MLX buffer cache capped at 1 GB, emptied after each picture | All | It costs no time |
| FLUX.1 decodes the picture in tiles | Limit under 13 GB, so 16 and 18 GB of memory | Decoding it whole peaks at 12.8 GB; tiles cost 0.5 s a picture and change its pixels slightly |
| klein computes in float16 | All | Fastest on the M1 family; mflux reports little or no gain on M4 and M5 |

klein never decodes in tiles: mflux leaves its decoder out of the low-memory tiling. On M3 and later,
and on every Max and Ultra, mflux compiles klein's denoising step by itself.

Only a 16 GB M1 Pro was available. The settings for every other Mac are untested: the limit there is
a rule, not a measurement, and the peaks the check shows are those of the M1 Pro, so FLUX.1 shows
10.8 GB although its whole decode needs more.

GB means 1024³ bytes everywhere in Reelforge: in the limit, the app and the docs. A
`peak_memory_mb` of 10914 is therefore 10.7 GB, under the limit of 11264.

`POST /api/workflows/check` gives the peak of a workflow before it runs: its heaviest step, from
the highest measured peak of each model, rounded up (`apps/api/reelforge/modules/workflows/domain/check.py`). A step whose
model was not measured is named instead of guessed. When a model is added or its settings change,
measure it, then update the table there and in the benchmarks.

## Model manager

`apps/api/reelforge/modules/steps/service/manager.py`:

- A step declares the model it needs; the manager loads it before the step and unloads it after,
  even when the step fails. Steps themselves never unload.
- Ollama models are unloaded with `keep_alive: 0`; in-process models (MLX, PyTorch MPS) are released
  and the cache cleared.
- Every step, finished or failed, records its status, wall time and peak memory in
  `jobs/<job-id>/metrics.json` (`{"peak_limit_bytes": …, "steps": {"script": {"status": "done",
  "seconds": 25.3, "peak_bytes": …}, …}}`); the job's step record gets them in stage 4.
- Peak memory is the physical footprint macOS reports, as in the
  [benchmark](../engineering/benchmarks.md): it includes Metal (GPU) allocations. The process's
  peak is reset when a step starts; a loaded Ollama model's server process is added before the
  model is unloaded. The resident size of the largest ffmpeg or ffprobe process the step ran is
  added too. On Linux (CI) the number is the process's lifetime peak resident size plus that child's.
- Steps and scenes run one after another, ffmpeg renders included; two models never run at once.
- Steps that run one after another with the same `model_key` share one load: the model stays
  loaded until a step needs another model or none, or a step fails.

## Artifact layout

Every node writes to `jobs/<job-id>/<node-id>/`, so two nodes of the same type never overwrite
each other. In the template each node's id is its step's name, which keeps the layout of jobs made
before workflows:

```text
jobs/<job-id>/
├── topic/topic.txt
├── script/script.json
├── keyframes/scene-01.png …
├── depth/scene-01.png …
├── motion/scene-01.mp4 …
├── voice/scene-01.wav …
├── subtitles/scene-01.json …
├── assemble/final.mp4
├── workflow.json
└── metrics.json
```

`metrics.json` has one entry per node id (`"steps"`), with the [cache](#cache) fields `key` and,
for per-scene nodes, `scene_keys`, and `take` after a [rerun](#run-again-from-a-step). A node that is
running is recorded `running` without a key.
`jobs/` is git-ignored. A step is `done` only when all its outputs are written. Every output is
written to a temporary name next to it (`scene-01.tmp.png`) and renamed when complete
(`modules/steps/infra/files.py`), so a crash never leaves a half-written file that looks finished; a kill
leaves at most a stale `.tmp` file, which the next run overwrites.

## Resume

`apps/api/reelforge/modules/workflows/service/engine.py` ([cache](#cache)) and `service/resume.py`; the CLI and
the worker call the same functions.

- A node is finished when it is a cache hit. The runner skips a finished node without loading its
  model.
- A node that runs again processes only the scenes whose output is missing; scenes written before
  a crash are kept, and so are scenes whose key did not change. `assemble` always renders the whole
  video. A resumed `motion` node loads the video model only if a `video` scene's clip is missing.
- A job folder from before workflows (no keys in `metrics.json`) is adopted: a node recorded `done`
  with all its outputs counts as finished and gets its keys; the `topic` node is added.
- `regenerate_scene(job_dir, n, image_prompt=None)` first updates the first script node's
  `script.json` atomically: a new `image_prompt` replaces the scene's prompt and keeps its `seed`;
  no prompt, or the same prompt after trimming, raises the scene's `seed` by 1 so the next draw is
  a new variant. It then deletes scene *n*'s file in every per-scene node after the script, and the
  outputs of the other nodes after it (the final video), so the change shows at once. The next run
  redraws only scene *n*, then assembles; other scenes are untouched.

### Run again from a step

`POST /api/jobs/{id}/steps/{name}/rerun` and Run again from here in the editor. The chosen step and
every step an arrow leads to from it start over: `start_over` deletes their folders and clears their
entries in `metrics.json`, so the next run finds no cache hit for them. The other steps are not
touched and are skipped, including a parallel branch: from `keyframes` on, the voice and the subtitles
stay. The old video is gone as soon as the rerun is queued.

| What | In a rerun |
| --- | --- |
| Seeds | The entry keeps a counter, `take`, one higher after every rerun of the step. A picture's seed is its scene's seed plus 100000 for every take, plus the frame critic's 1000 for every round, so a rerun draws new pictures. The picture of the character gets a new seed too, so the character can look different. Steps without a seed make nearly the same result: a repeated voice kept the length of every clip, but its files were not identical |
| Script and critic loop | One unit, as in the cache: choosing the script or its critic starts both again from round 1 |
| Keyframes and frame critic loop | The same: choosing either draws and judges every scene again |
| Review | Asks again when it is among the redone steps, because its script may be new; below it the approval stays |
| Edited scene | Kept, unless the script itself is redone: then the model writes a new script and the edits are gone |

A rerun that is stopped or fails goes on like any other job: the take is on disk, so the scenes that
were drawn are kept and the missing ones get the same seeds.
