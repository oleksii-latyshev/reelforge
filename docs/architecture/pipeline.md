# Pipeline

Seven steps turn a topic into a video. Each step runs over all scenes, then hands its outputs to the
next through files in `jobs/<job-id>/`.

## Steps

| # | Step | Input | Output | Default model |
| --- | --- | --- | --- | --- |
| 1 | `script` | Topic | `script.json`: character, scenes (narration, image prompt, motion type) | Ollama, Qwen3 8B (Q4_K_M) |
| 2 | `keyframes` | Image prompts + character | One 576×1024 PNG per scene | mflux, FLUX.1 schnell 4-bit, low-RAM settings |
| 3 | `depth` | Keyframes | One depth map per scene | Depth Anything V2 Small |
| 4 | `voice` | Narration per scene | One WAV per scene, one call per scene | Kokoro |
| 5 | `subtitles` | Voice WAVs | Word timings per scene | mlx-whisper |
| 6 | `motion` | Keyframe + depth map + voice WAV length | One 1080×1920 clip per scene, as long as its WAV | Depth parallax rendered with ffmpeg; LTX-Video for `motion: video` scenes |
| 7 | `assemble` | Clips, WAVs, timings | `final.mp4`, 1080×1920 | ffmpeg; captions drawn with Pillow |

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
The exact schema is the `Script` model in `apps/api/src/reelforge/pipeline/script.py`.

The step asks the LLM for `character`, `style` and 6–8 scenes of `narration` and `image_prompt`,
using Ollama structured output with the model's JSON schema; `topic`, `motion: parallax` and `seed:
42` are filled in by the step, never written by the model. The prompt asks for a `character` of
15–30 words that lists only what can be seen (kind, colours, clothing, one distinctive detail) and
for each `image_prompt` to show the character, named only by its kind, so the keyframes repeat one
exact description. Each narration is 90–130 characters, a limit in the schema that Ollama enforces
while the model writes; Qwen3 8B ignores word counts in the prompt. Thinking is off (`think:
false`). An answer is rejected when it is not valid JSON, has fewer than 6 or more than 8 scenes, or
its narration would not take 30–45 s to speak at Kokoro's measured 3.0 words a second (90–135 words
in total; [benchmarks](../engineering/benchmarks.md)). A rejected answer is retried with the answer
and the reason, up to 3 attempts; then the step fails with the last reason. The model is unloaded
(`keep_alive: 0`) when the step ends, also on failure.

### Keyframes

The `keyframes` step draws one 576×1024 PNG per scene into `keyframes/scene-NN.png`. The prompt is
`<character>. <image_prompt>. <style>, vertical composition.`, so every keyframe repeats the same
character and style; every scene uses its own `seed`, 42 unless it was regenerated without a new
prompt ([Resume](#resume)); the same starting noise keeps the character's look closer across scenes
and makes the same script draw the same pictures. A keyframe that already exists is kept, so a rerun
after a crash draws only the missing ones, and when none is missing the model is not loaded. The
mflux provider loads FLUX.1 schnell once, encodes every prompt first, then lets mflux's low-RAM
settings drop the text encoders before drawing; the model is unloaded when the step ends, also on
failure. The code is `apps/api/src/reelforge/pipeline/keyframes.py`.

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

The filter graph is built in `apps/api/src/reelforge/providers/local/parallax.py`, which documents
each filter.

A scene marked `motion: video` gets generated motion from LTX-Video 2B (0.9.8 distilled, bf16) in
ComfyUI. This is an experiment, off unless the run asks for it (`reelforge run --video`); without
it, such a scene fails the step. `providers/local/ltx_video.py` starts ComfyUI on the first video
scene, with its own input and output folders. The prompt for each video scene combines its image
prompt, the style, the character and the camera move. T5 encodes all of them in one ComfyUI prompt
of its own, and ComfyUI then restarts, so the text encoder and the video model are never in memory
together. ComfyUI stops when the step ends, and the model leaves memory with the process.

The model renders 480×832 at 24 fps, at most 97 frames (about 4 s). ffmpeg then slows the clip
down to fill the scene, at most 1.5×, holds the last frame for the rest, and scales it to
1080×1920 at 30 fps. The ComfyUI server's peak memory counts towards the step's. A clip takes
about 3.3 min and the step peaks at 9.7 GB ([benchmarks](../engineering/benchmarks.md#ltx-video)).

### Voice

The `voice` step speaks each scene's `narration` into `voice/scene-NN.wav`, one Kokoro call per
scene (Kokoro's memory grows with the length of one call). Kokoro runs through mlx-audio with the
benchmarked model `mlx-community/Kokoro-82M-bf16`, voice `af_heart`, American English, speed 1.0.
Each file is a standard mono 16-bit PCM WAV at Kokoro's 24 kHz, readable with Python's `wave`
module. The model loads on the first scene and is unloaded when the step ends, also on failure.
The code is `apps/api/src/reelforge/pipeline/voice.py`.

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

`start` and `end` are seconds from the start of that scene's WAV, not of the video; `text` is
Whisper's spelling, with punctuation attached to the word and no surrounding spaces. The step
checks that every scene's WAV exists before loading the model, and unloads it when the step ends,
also on failure. The exact schema is the `Subtitles` model in
`apps/api/src/reelforge/pipeline/subtitles.py`.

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
The code is `apps/api/src/reelforge/pipeline/assemble.py`.

### Running every step

`reelforge run "<topic>"` (`apps/api/src/reelforge/cli.py`) runs the seven steps in the order of
the table above in `jobs/<date-time>/` (or `--job-dir`), printing each step as it starts and its
wall time and peak memory when it ends. The [model manager](#model-manager) loads and unloads each
step's model; local providers are imported only by their step. A failed step prints its message
and the command exits with status 1.

`reelforge run --job-dir <dir>` without a topic resumes that job (the topic is read from
`script/script.json`); with a topic and an existing folder it resumes as well.
`reelforge regenerate <dir> --scene N` redoes scene *N* and the final video. Both follow
[Resume](#resume), and both take `--video` for scenes marked `video`.

## Memory budget

The target machine is a MacBook M1 Pro with 16 GB of unified memory shared by the OS, the browser
and the GPU. Only one heavy model is loaded at a time; the peak of a run is the peak of its largest
step, not the sum. The limit is 11 GB peak memory per step, leaving about 5 GB for the OS and a
browser; the model manager prints a warning when a step goes over it. The largest step,
`keyframes`, peaks at 10.6 GB ([benchmarks](../engineering/benchmarks.md#results)).

## Model manager

`apps/api/src/reelforge/pipeline/manager.py`:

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
  model is unloaded. On Linux (CI) the number is the process's lifetime peak resident size.
- Only light work runs in parallel (ffmpeg renders of separate scenes); two models never do.

## Artifact layout

```text
jobs/<job-id>/
├── script/script.json
├── keyframes/scene-01.png …
├── depth/scene-01.png …
├── motion/scene-01.mp4 …
├── voice/scene-01.wav …
├── subtitles/scene-01.json …
├── assemble/final.mp4
└── metrics.json
```

`jobs/` is git-ignored. A step is `done` only when all its outputs are written. Every output is
written to a temporary name next to it (`scene-01.tmp.png`) and renamed when complete
(`pipeline/files.py`), so a crash never leaves a half-written file that looks finished; a kill
leaves at most a stale `.tmp` file, which the next run overwrites.

## Resume

`apps/api/src/reelforge/pipeline/job.py`; `run_pipeline` in `cli.py` applies it, and the worker
calls the same functions.

- A step is finished when `metrics.json` records it `done` and all its outputs exist. The runner
  skips a finished step without loading its model.
- A step that runs again processes only the scenes whose output is missing; scenes written before
  a crash are kept. `assemble` always renders the whole video.
  A resumed `motion` step starts ComfyUI only if a `video` scene's clip is missing.
- `regenerate_scene(job_dir, n, image_prompt=None)` first updates `script.json` atomically: a new
  `image_prompt` replaces the scene's prompt and keeps its `seed`; no prompt, or the same prompt
  after trimming, raises the scene's `seed` by 1 so the next draw is a new variant. It then deletes
  scene *n*'s outputs from `keyframes` onwards (`keyframes`, `depth`, `voice`, `subtitles`,
  `motion`) and the final video, and removes those steps from `metrics.json`, so they count as
  `pending`. The next run redraws only scene *n*, then assembles; other scenes are untouched.
