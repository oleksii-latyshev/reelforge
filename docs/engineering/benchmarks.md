# Model benchmarks

How long each local model takes and how much memory it needs on the target machine. The model,
quantisation and keyframe choices in [decisions](../decisions.md) rest on these numbers.

## Method

`apps/api/scripts/benchmark_models.py` runs each model once on one representative input, one model
at a time. It is a standalone [uv script](https://docs.astral.sh/uv/guides/scripts/) with its own
dependencies, so CI never installs or imports the Apple-Silicon-only libraries it uses. It runs
from the repository root, on macOS with Apple Silicon only.

| Model | Library | Input | Output |
| --- | --- | --- | --- |
| Qwen3 8B, Gemma 3 | Ollama, `/api/generate` with a JSON schema, thinking off | Script prompt for one topic | `script.json` |
| FLUX.1 schnell, 4-bit (`mflux-community/flux-1-schnell-mflux-q4`) | mflux, 4 steps | One image prompt: a first image, then one keyframe at 576×1024 and one at 720×1280 | Keyframes |
| Depth Anything V2 Small | transformers on PyTorch MPS | The 720×1280 keyframe | Depth map |
| Kokoro 82M | mlx-audio, voice `af_heart` | Seven sentences of narration (about 30 s), one call per sentence | WAV |
| Whisper large-v3-turbo | mlx-whisper, word timestamps | The Kokoro WAV | Word timings |

Each model runs in its own child process, so it is fully released before the next one starts.

- FLUX runs as mflux's `--low-ram` does, but keeps the transformer for the next image: the text
  encoders are dropped after the prompt, MLX's buffer cache is capped at 1 GB and the VAE is tiled.
- The first FLUX image also encodes the prompt and warms up Metal, which the pipeline pays once per
  job, so it is timed apart from the keyframes. Keyframe sizes are 9:16, in multiples of 16.
- Kokoro gets one call per sentence, as the pipeline makes one WAV per scene, because memory grows
  with the length of a call.
- **Load** is the time to load the weights into memory; **Run** is inference on the input;
  **Wall** is the whole child process, including Python imports.
- **Peak memory** is the process's lifetime peak physical footprint (`proc_pid_rusage`,
  `ri_lifetime_max_phys_footprint`): what Activity Monitor shows as Memory, including Metal
  allocations in unified memory. For Ollama it is read from the process that serves the model
  (`llama-server` in Ollama 0.40, `ollama runner` before), as the larger of that footprint and the
  resident size, because Ollama maps some models' weights from the file and those pages are not in
  the footprint. The model is unloaded with `keep_alive: 0` afterwards.
- Weights are already downloaded before a run, so no time is download time. Nothing else heavy
  runs during the benchmark; Ollama must have no model loaded when it starts.

```bash
ollama serve   # in another terminal, if Ollama is not running
uv run --script apps/api/scripts/benchmark_models.py
```

`--only` runs a subset (`depth` needs `flux` output, `whisper` needs `kokoro` output in the same
`--out` folder). Outputs and `results.json` go to `jobs/benchmarks/<timestamp>/`, and the script
prints a Markdown table for this document.

## Results

MacBook Pro, Apple M1 Pro, 16 GB, macOS 27.2.1; 2026-12-08. Ollama 0.40.8, MLX 0.32.5, mflux 0.24.0,
mlx-audio 0.6.10, mlx-whisper 0.4.3, PyTorch 2.15.0, transformers 5.24.1. The Claude desktop app
and VS Code were open, as in normal use.

| Model | Load (s) | Run (s) | Wall (s) | Peak memory (GB) | Notes |
| --- | --- | --- | --- | --- | --- |
| Qwen3 8B, Q4_K_M | 3.1 | 25.1 | 28.3 | 5.44 | 447 tokens at 18.4 tok/s; valid JSON, 5 scenes |
| Gemma 3 12B, Q4_K_M | 6.7 | 58.6 | 65.6 | 9.28 | 668 tokens at 11.7 tok/s; valid JSON, 6 scenes |
| FLUX.1 schnell, 4-bit | 3.6 | 311.0 | 317.6 | 10.64 | Per keyframe: 90.2 s at 576×1024, 129.3 s at 720×1280; first image 91.5 s |
| Depth Anything V2 Small | 0.8 | 0.8 | 9.9 | 1.54 | One 720×1280 keyframe |
| Kokoro 82M | 0.4 | 7.2 | 8.3 | 3.44 | 27.9 s of audio, 0.26× real time; 83 words, 3.0 words/s |
| Whisper large-v3-turbo | 0.5 | 4.3 | 7.3 | 2.77 | 83 words with timestamps; transcript matches the narration exactly |

GB here is 1024³ bytes. *Run* for Flux covers three images: the first image and one keyframe at
each size.

What else the runs showed:

- **Flux needs mflux's low-RAM settings.** Through the plain Python API it keeps the text
  encoders and an unbounded MLX cache: 16.2 GB peak and heavy swapping. With the settings the
  mflux CLI uses for `--low-ram` (text encoders dropped after encoding, 1 GB cache limit, tiled
  VAE), the peak is 10.6 GB. The script applies them; the pipeline must too.
- **Flux has no warm-up cost.** The first image takes as long as the next one at the same size,
  so a job of *n* scenes costs about *n* × 90 s at 576×1024.
- **Kokoro's memory grows with the length of one call.** One sentence per call peaks at 3.4 GB;
  the whole 28-second narration in one call peaked at 7.8 GB. The voice step speaks one scene per
  call.
- **LLM speed varies between runs.** Over four runs the same day, Qwen3 8B generated 14–23 tok/s
  and Gemma 3 12B 10–14 tok/s, with Gemma 1.4–1.6× slower in each run.
- **Both LLMs return valid JSON** when the schema is passed as Ollama's `format`. In this one
  sample Gemma's narration was more detailed. Qwen's contained a factual slip and a typo in one
  image prompt.

## Full run

One `reelforge run "Why octopuses have three hearts"` on the same machine, 2026-12-10: 6 scenes,
38.7 s of video, 11.8 min in all. Per-step numbers come from the job's `metrics.json`
([model manager](../architecture/pipeline.md#model-manager)); every step stayed under the 11 GB
limit.

| Step | Wall (s) | Peak memory (GB) |
| --- | --- | --- |
| script | 33.7 | 6.1 |
| keyframes | 565.3 | 10.6 |
| depth | 20.2 | 1.6 |
| voice | 12.0 | 3.8 |
| subtitles | 22.5 | 3.2 |
| motion | 40.0 | 1.4 |
| assemble | 14.1 | 0.6 |

The script peak is higher than Qwen3 alone (5.4 GB) because it adds the pipeline's own process
to Ollama's.

## Peak memory by step

The highest peak of each step over the real runs on the same machine, rounded up to 0.1 GB. The
check before a run uses the last column (`apps/api/reelforge/modules/workflows/domain/check.py`).

| Step | Model | Highest peak (MB) | GB, rounded up |
| --- | --- | --- | --- |
| topic | None | 38 | 0.1 |
| script | Ollama, Qwen3 8B | 6328 | 6.2 |
| agent (critic) | Ollama, Qwen3 8B | 6327 | 6.2, as the script: one model |
| review | None | 36 | 0.1 |
| keyframes | mflux, FLUX.2 klein 4B | recorded as 8.57 GB | 8.6 |
| keyframes with `mflux` | mflux, FLUX.1 schnell | 10963 | 10.8 |
| frame-critic | Ollama, Qwen3-VL 8B | 8650 | 8.5 |
| depth | Depth Anything V2 Small | 1817 | 1.8 |
| voice | Kokoro | recorded as 4.2 GB | 4.3 |
| subtitles | mlx-whisper | 3229 | 3.2 |
| motion | None, depth parallax | 2112 | 2.1 |
| motion with `video` | LTX-2.3 | 9416 | 9.2 |
| assemble | None | 1656 | 1.7 |

The runs: the full run above, the run with FLUX.2 klein below (the first since ffmpeg counts in a
step's peak, hence the higher motion and assemble), the repeated keyframes steps
of the [low-memory measurements](#low-memory-settings) (2026-12-24, klein's highest peak), the four README examples (2026-12-12), a full run from the app
(2026-12-20, [pull request 61](https://github.com/oleksii-latyshev/reelforge/pull/61)), a run
with two voices and no pictures (2026-12-20), two full runs after the fix below (2026-12-20) and, for
LTX-2.3, [its own run](#ltx-23). The critic ran once after the script, sharing its load
(2026-12-21, Ollama 0.40.8): 7.2 s for one answer. A script–critic loop then ran through the API
and the worker, pass score 9, up to 3 rounds (2026-12-21): every round scored 8, so it ended at the
limit and kept round 3. The script took 24.6, 22.3 and 21.6 s a round and the critic 7.8, 6.4 and
5.9 s, 89 s in all, on one load of the model. A run with a review step (2026-12-21) paused after the
script (29.5 s, 5792 MB) with no model loaded, waited through a restart of the API and the worker,
and after the approval the review took 0.0 s at 29 MB and the critic 12.4 s at 6303 MB. The
"Explainer with critic" template then ran through the API and the worker (2026-12-21), while its critic still had the default pass score of 8: script 27.0 s
at 4466 MB, critic 6.8 s at 4505 MB (score 8, passed in round 1), a pause at the review, then after
the approval review 0.0 s at 36 MB, keyframes 691.9 s at 10716 MB, depth 21.9 s at 1660 MB, voice
13.4 s at 3998 MB, subtitles 20.0 s at 3210 MB, motion 43.7 s at 1399 MB and assemble 14.0 s at
646 MB, for a 41 s video. Keyframes took longer than the usual 80 s a scene because the Mac had
10 GB in swap from other programs; the peaks are as measured. Steps on a cloud provider were not
measured.

One number is left out: the run from the app recorded 7737 MB for `depth`. The peak counter was
reset before Flux was unloaded, so the step's peak started from Flux's weights. Measured at that
switch, the process held 7700 MB at the reset and 1.0 GB after the unload, before Depth Anything
loaded: the two models were never in memory together. The manager now unloads first, and `depth`
right after Flux peaks at 1665–1687 MB.

## Keyframes with FLUX.2 klein

One `reelforge run "Why cats always land on their feet"` on the same machine, 2026-12-23: 6 scenes,
43.4 s of video, 7.7 min in all. The keyframes step loads klein twice, draws the character once and
six scenes from it.

| Step | Wall (s) | Peak memory (GB) |
| --- | --- | --- |
| script | 22.5 | 6.1 |
| keyframes | 363.5 | 8.3 |
| depth | 4.9 | 1.8 |
| voice | 4.8 | 3.8 |
| subtitles | 11.5 | 3.0 |
| motion | 41.5 | 2.1 |
| assemble | 14.4 | 1.6 |

The cat is recognisable in all six pictures, in five different shots. In separate runs a scene took
58–60 s from the picture of the character and the picture itself 30 s.

Qwen3 8B wrote nine scripts under the shot rules, counting the one of this run. Seven passed at the
first attempt; two needed a second one, both for a shot repeated in neighbouring scenes.

## Low-memory settings

What the low-memory settings of mflux 0.24.0 cost on the same machine (MLX 0.32.5, 2026-12-24). They
decide what a Mac with more memory switches off ([memory budget](../architecture/pipeline.md#memory-budget)).

**MLX buffer cache, klein, one picture from a reference.** The pictures are identical to the pixel.

| Size, steps | Cache | Time of each draw (s) |
| --- | --- | --- |
| 576×1024, 4 | 1 GB | 65.7, 68.0 |
| 576×1024, 4 | Unlimited | 71.2, 69.3; the Mac was swapping, 6.9 GB left in the cache |
| 288×512, 2 | None | 22.6, 22.8, 22.8 |
| 288×512, 2 | Unlimited | 24.1, 24.6, 23.0; 6.8–6.9 GB left in the cache |

Even with no cache at all klein is not slower, so the cap costs nothing.

**VAE tiling, FLUX.1 schnell, the same 576×1024 latents decoded three times.**

| Decode | Time (s) | Peak MLX memory (GB) |
| --- | --- | --- |
| In 512-pixel tiles | 2.1, 2.1, 2.1 | 10.0 |
| Whole | 1.7, 1.6, 1.5 | 12.8 |

The whole picture took 68.1 s, so tiling costs under 1 % of it. It also moves the pixels by 3.7 of 255
levels on average and 92 at most. The whole decode is over the 11 GB limit, so 16 GB keeps the tiles.

**The keyframes step before and after** the settings follow the Mac: the character and two scenes, run in
turn under the same load. All pictures are identical to the pixel.

| Code | Wall (s) | Peak memory (GB) |
| --- | --- | --- |
| Before | 170.4, 165.0 | 8.29, 8.57 |
| After | 164.5, 144.7 | 8.56, 8.08 |

## Critic scores

Does the critic's score follow the script? The first critic let the model choose a score from 1 to
10. The critic now asks yes-or-no questions about the narration and adds the score up in code
([pipeline](../architecture/pipeline.md#agents)). Both use Qwen3 8B, Ollama 0.40.8, 2026-12-24.

### Scripts made worse on purpose

Twelve topics, one script each: eleven from today's script step and an older one about the Moon,
where the step gave no valid script. Every script got seven copies with one fault put in by hand, one copy with a sentence
reworded without changing its meaning, and a stronger script on the same topic written by hand. All of it was written before any
model judged it. The questions were chosen on six topics; the other six were judged once, at the end.

How many of the copies score lower than their script:

| Fault put in | Chosen by the model: tuning, held-out topics | Added up from checks: tuning, held-out topics |
| --- | --- | --- |
| A wrong fact | 3 of 6, 3 of 6 | 5 of 6, 6 of 6 |
| A dull opening | 5 of 6, 5 of 6 | 5 of 6, 6 of 6 |
| A scene off the topic | 6 of 6, 6 of 6 | 6 of 6, 6 of 6 |
| A scene with empty phrases | 3 of 6, 2 of 6 | 6 of 6, 5 of 6 |
| An ending that says nothing | 5 of 6, 5 of 6 | 5 of 6, 6 of 6 |
| A repeated scene | 4 of 6, 0 of 6 | 6 of 6, 6 of 6 |
| **All faults in the narration** | **26 of 36, 21 of 36** | **33 of 36, 35 of 36** |
| A picture that does not fit | 6 of 6, 6 of 6 | 0 of 6, 0 of 6 |
| The stronger script scores higher | 0 of 6, 1 of 6 | 4 of 6, 3 of 6 |

- **The same script twice:** the first critic changed its score for 1 of 12, by 1. The checks gave the
  same score in all 12 rounds of the loop below, each judged twice; the first critic changed its
  own in 3 of the 12.
- **A reworded sentence** moved the first critic's score in 1 of 12 scripts and the new one's in 2,
  by 1.
- **It finds broken scripts, not great ones.** Five of the 12 stronger scripts did not score higher
  than the draft, often because of their opening or ending.
- **It does not see the pictures.** With the image prompts in the question, a changed picture moved
  the score while the narration stayed the same, twice in four topics, so they were left out.
- The faults are blunter than those of a real draft, so expect less on real scripts.

Also tried on the tuning topics: one score read from the probabilities of the digits (rounded, lower
for 25 of 42 faults) and asking which of two scripts is better. Asked in both
orders, the pair found all 42 faults, but it gives no score to hold against a pass score, it
preferred the draft to the stronger script on 4 of 6 topics, and it was not run on the held-out ones.

### The loop on four topics

The loop script ⇄ critic, three rounds each. "Changed" is how much of the narration differs from the
round before (1 − `difflib` ratio, 0 = the same words). First the critic that chose its score
(2026-12-21):

| Topic | Scores by round | Weakest scene | Changed, round 1→2, 2→3 |
| --- | --- | --- | --- |
| Why octopuses have three hearts | 8, 8, 8 | 2, 2, 2 | 0.25, 0.00 |
| How vaccines train the immune system | 8, 8, 8 | 5, 3, 2 | 0.16, 0.09 |
| Why the sky is blue | 8, 8, 8 | 2, 2, 2 | 0.80, 0.18 |
| How bees decide where to build a new hive | 8, 8, 8 | 3, 3, 4 | 0.00, 0.02 |

Then the critic that adds its score up, on new scripts, with the first critic asked twice about the
same scripts (2026-12-24):

| Topic | Scores by round | First critic, asked twice | Weakest scene | Changed, round 1→2, 2→3 |
| --- | --- | --- | --- | --- |
| Why octopuses have three hearts | 7, 4, 4 | 8 8, 7 7, 7 7 | 6, 6, 6 | 0.18, 0.15 |
| How vaccines train the immune system | 7, 6, 6 | 7 7, 7 7, 7 7 | 1, 6, 6 | 0.97, 0.00 |
| Why the sky is blue | 1, 4, 7 | 7 8, 8 7, 7 8 | 5, 6, 6 | 0.98, 0.32 |
| How bees decide where to build a new hive | 6, 6, 2 | 7 7, 7 7, 6 6 | 6, 6, 6 | 0.97, 0.49 |

Read by eye:

- **Right:** the sky script lost a repeated scene and wrong statements and rose from 1 to 7. The octopus ending
  became a repeat of scene 4 and the score fell. A bees scene became a copy of the one before and
  the score fell. The vaccine narration that did not change kept its score.
- **Wrong:** the vaccine and bees scripts got a better opening in round 2 and did not score higher:
  one lost a point for repeats that the first round had too, and "Where should bees build their next hive?"
  did not count as a question. A false claim about volcanic vents was not found.

The writer often makes a script worse, so keeping the round with the best score matters: the loop
would keep rounds 1, 1, 3 and 2. No round reached 9, the pass score of the "Explainer with critic"
template at the time. A critique took 15.4 s on average (10.5 to 19.9 s), an answer
of the first critic 6.0 s.

The same loop ran once more through the engine with a pass score of 9, on "Why octopuses have three
hearts" (2026-12-24): it scored 9 and passed in round 1, in 51.5 s (script 31.0 s at 5705 MB, critic
20.3 s at 5341 MB, one load of the model), with two problems still named in its answer. So a pass
means few faults, not none.

### After the new image prompt rule

The script's prompt then changed ([image prompts](#image-prompts-and-the-narration)), so the loop ran
again on the same topics, three rounds each, every round judged twice with the same score
(2026-12-24):

| Topic | Scores by round | Weakest scene | Changed, round 1→2, 2→3 | Kept |
| --- | --- | --- | --- | --- |
| Why octopuses have three hearts | 5, 3, 5 | 6, 6, 6 | 0.89, 0.16 | 3 |
| How vaccines train the immune system | 8, 8, 8 | 1, 1, 6 | 0.00, 0.97 | 3 |
| Why the sky is blue | 5, 5, 6 | 6, 6, 6 | 0.08, 0.98 | 3 |
| How bees decide where to build a new hive | 8, 6, 7 | 1, 7, 7 | 0.14, 0.49 | 1 |

- **No round of the 12 reached 9**, as before the change; four reached 8. With a pass score of 9 the
  loop nearly always runs all its rounds and keeps the best one.
- **With 8, two of the four topics would stop at round 1.** The bees loop would keep the same script.
  The vaccine loop would miss round 3, which opens with a question instead of a statement.
- **What a round costs:** 30.9 s for the script (26.1 to 35.6 s) and 15.3 s for the critique (12.6 to
  16.9 s), so rounds 2 and 3 add about a minute and a half.

The templates with a script critic therefore pass at 8 since 2026-12-24: 9 was out of reach in all 24
rounds of the two tables.

### A full reel with the critic

The whole "Explainer with critic" template on "Why octopuses have three hearts", pass score 9
(2026-12-24): 6 scenes, 42.6 s of video, 11 min 6 s for all steps, no step above 8.6 GB. The run was
started again before the keyframes because the local libraries were not installed; the engine kept
the finished steps. The review step was approved by a script.

| Step | Time | Peak |
| --- | --- | --- |
| script, 3 rounds | 91.0 s | 5.7 GB |
| critic, 3 rounds | 45.4 s | 5.9 GB |
| review | 0.0 s | 0.1 GB |
| keyframes: the character and 6 scenes | 410.5 s | 8.6 GB |
| depth | 19.9 s | 1.8 GB |
| voice | 13.9 s | 3.9 GB |
| subtitles | 20.6 s | 3.1 GB |
| motion | 45.2 s | 2.1 GB |
| assemble | 19.4 s | 1.7 GB |

The scores were 3, 4 and 2, and round 2 went on. **The critic was right about the repeats and missed
the error:** five of the six scenes say the same thing again, and each round it said so. All three
scripts also say that two hearts pump blood to the body and the third keeps the octopus alive out
of water, which is wrong (two serve the gills, one the body), and no check caught it. The loop did not
repair the script, and a script below the pass score still becomes a video unless the review stops it.

## Image prompts and the narration

Does the picture show what the narration of its scene says? The rule was written down before the
prompt changed: yes when a viewer without sound would see what the narration's main claim is about,
no when the character only sits, stands or looks beside things that belong to the topic; doubt counts
as no. Qwen3 8B, Ollama 0.40.8, 2026-12-24.

The prompt was chosen on six topics (cats, octopuses, vaccines, the blue sky, bees, volcanoes) and
then compared with the old one on eight others, three scripts per topic and prompt. The scenes of both
were shuffled and labelled from their text, without the prompt's name.

| Held-out topic | Old prompt | New prompt |
| --- | --- | --- |
| How chameleons change colour | 6 of 18 | 15 of 18 |
| How salmon find their way home | 7 of 18 | 15 of 18 |
| Why leaves turn red in autumn | 8 of 18 | 10 of 18 |
| How a refrigerator keeps food cold | 11 of 19 | 17 of 18 |
| Why we yawn | 8 of 18 | 10 of 18 |
| How the pyramids were built | 9 of 12 | 17 of 18 |
| Why the sea has tides | 2 of 18 | 9 of 19 |
| How yeast makes bread rise | 16 of 18 | 18 of 18 |
| All | 67 of 139 (48%) | 111 of 145 (77%) |

- **The difference is 28 points**, with a 95% interval of 13 to 44 when whole scripts are resampled.
- **Weak spots:** a claim with nothing to see, such as why we yawn, still gets the character in a
  place. Prompts that cannot be drawn as asked (a number on a dial, two moments at once, gravity)
  went from 2 of 139 to 7 of 145.
- **Limits:** one labeller, Claude, judged text and not pictures. The new prompt more often starts a
  sentence with a capital letter, so the labels were not perfectly blind.
- **Tried and dropped:** a `visible_fact` field that the model fills before the image prompt. On one
  script for each tuning topic, it wrote the same narration in all eight bee scenes, and together with
  the new rules it copied abstract sentences into the image prompts ("The octopus balances oxygen,
  movement, and rest with three hearts").
- **Retries:** 27 answers for 24 scripts, against 26 before, when one topic failed after three.

### A full reel with the new prompt

`reelforge run "Why cats always land on their feet"`, default workflow, 2026-12-24: 7 scenes, 43.3 s of
video, 11 min 22 s in all, no step above 8.6 GB. The cat was a tuning topic, so this shows the
drawing, not the gain.

| Step | Time | Peak |
| --- | --- | --- |
| script | 34.9 s | 5.7 GB |
| keyframes: the character and 7 scenes | 525.4 s | 8.6 GB |
| depth | 22.4 s | 1.8 GB |
| voice | 11.8 s | 3.6 GB |
| subtitles | 21.7 s | 3.1 GB |
| motion | 48.8 s | 2.0 GB |
| assemble | 16.7 s | 1.7 GB |

Six of the seven image prompts show the narrated fact; the last has the cat on a windowsill. By eye,
four keyframes show the cat in the air or falling. The two landings are weak: one looks like a cat
lying on the grass, the other like a cat standing on a carpet. **Poses in action are harder to
draw:** scene 3 has two tails, scenes 1, 2 and 4 have tangled or missing legs, and in scene 5 the head
rests on a shelf in mid-fall. The [frame critic](#frame-critic) is the step that looks for this.

## Frame critic

Can a small local vision model tell a weak keyframe from a good one? 54 keyframes from earlier runs
were labelled by eye before any model saw them: 19 bad (two heads, a missing or extra leg, a human
body on an octopus, two hearts instead of three), 27 good and 8 borderline, left out below. 18 of
the 54 were a second set from three other topics. Ollama 0.40.8, 2026-12-24.

| Model and questions | Bad frames found | Good frames failed |
| --- | --- | --- |
| Gemma 3 12B, all questions in one JSON answer (stopped after 28 of these frames) | 12 of 15 | 10 of 13 |
| Qwen3-VL 8B, the same | 15 of 15 | 17 of 17 |
| Qwen3-VL 8B, separate yes-or-no questions, as shipped | 17 of 19 | 9 of 27 |

The first two rows judge the first set only. In the last row, by question and set:

| Set | Broken anatomy: bad, good | Misses the prompt: bad, good | Either: bad, good |
| --- | --- | --- | --- |
| First | 9 of 15, 1 of 17 | 9 of 15, 4 of 17 | 13 of 15, 5 of 17 |
| Second | 2 of 4, 4 of 10 | 2 of 4, 2 of 10 | 4 of 4, 4 of 10 |

- **The numbers flatter it.** The wording was chosen after seeing answers on both sets, so expect
  worse on a new topic. About one good frame in three is drawn again for nothing, about 58 s each.
- **It does not count legs reliably.** It missed a cat without front legs and one that
  stands upright instead of twisting in the air. It failed all six bees, three of them labelled
  good.
- **The character:** against the reference picture it found 7 of 11 swapped characters and failed
  none of the 11 right ones. All four misses were octopuses, three of them with a human body.
- **The narration is not judged.** Asked whether a frame fits it, the model did no better than chance
  (it said no to 11 of 19 bad and 19 of 27 good frames).
- **Time:** about 7 s for the two questions about a frame and 18 s for a comparison with the reference
  on its own; a further question about a picture already read takes under a second.
- **Memory grows with the frames.** Ollama's runner keeps each picture it read, about 150 MB a frame,
  until the model is unloaded: from 6.6 GB to 13.0 GB over these 76 requests. A round has at most
  eight frames, and the loop unloads the model after each round.

### A full run with the loop

"Why cats always land on their feet" with the "Explainer with frame critic" template, up to 3
rounds (2026-12-24): 13 min 49 s in all, no step above 8.5 GB.

| Step | Time | Peak |
| --- | --- | --- |
| script | 27.9 s | 2.5 GB |
| keyframes: the character, 6 scenes, 2 drawn again | 487.9 s | 8.3 GB |
| frame-critic: 8 frames in 3 rounds | 195.4 s | 8.4 GB |
| depth | 20.4 s | 2.0 GB |
| voice | 12.9 s | 3.7 GB |
| subtitles | 20.0 s | 3.1 GB |
| motion | 46.4 s | 2.0 GB |
| assemble | 14.3 s | 1.6 GB |

Five of six scenes passed at once and were not drawn again. The critic failed scene 2, the cat in
mid-air, and was right: a hind leg was missing. The loop did not repair it:

| Round | Broken anatomy | Seen by eye |
| --- | --- | --- |
| 1 | 0.80 | One hind leg is missing |
| 2 | 0.57 | All four legs are there, in a human pose |
| 3, kept | 0.56 | One hind leg runs into the tail |

Round 2 was the better drawing, and a difference of 0.01 chose the other. So the critic finds a weak
frame more reliably than it ranks two weak ones, and a new seed does not always cure a pose the
image model draws badly. No run has yet shown a frame repaired by the loop.

## LTX-2.3

One `reelforge run "Why octopuses have three hearts" --video` on the same machine, 2026-12-24, with
scenes 2 and 4 set to `"motion": "video"`: 6 scenes, 42.6 s of video, 31.5 min in all. LTX-2.3 22B
distilled, 4-bit (`dgrauet/ltx-2.3-mlx-q4`), ltx-2-mlx 0.19.0, computed in float16, 512×896 at
24 fps, 8 steps at half size and 3 at full size.

| Step | Wall (s) | Peak memory (GB) |
| --- | --- | --- |
| script | 30.5 | 5.7 |
| keyframes | 417.7 | 8.4 |
| depth | 14.3 | 1.8 |
| voice | 13.0 | 3.9 |
| subtitles | 20.3 | 3.1 |
| motion, 2 video and 4 parallax clips | 1377.2 | 9.2 |
| assemble | 17.0 | 1.7 |

Time grows with the length of the scene. The 5.0 s scene spent 383 s and the 7.8 s scene 680 s in
the sampling steps; loading and decoding come on top. A separate 7.7 s clip of a cat took 719 s in all and
peaked at 7.5 GB, and encoding a prompt took 39 s once per job and peaked at 7.9 GB. The step's
peak also counts its largest ffmpeg process.

Two ways to fill a 7.4 s scene were considered. A 97-frame clip lasts 4 s: slowed down 1.5× it
would still hold a frozen picture for the last 1.3 s. A clip as long as the scene needs neither,
and the cat, its collar and the small scar on its face held for all 185 frames, so the
provider renders the whole length.

The prompt of that run also asked the camera to move closer. In the 5.0 s scene it rushed in and
ended on a blurred face. With a still camera, the same keyframe and seed kept the framing and the
character to the last frame, and so did a new keyframe for scene 4. The prompt now asks for a
still camera.

Resume and redrawing one scene were checked on the same job. A run killed in the middle of scene 2
was started again: only scene 2's clip and the final video were rendered (motion 515.4 s, 8.8 GB).
`reelforge regenerate --scene 4 --video` redid only scene 4 and the final video (motion 855.0 s,
9.0 GB; 15.8 min in all).

LTX-2.3 replaced LTX-Video 2B in ComfyUI, which took about 3.3 min per 4 s clip and peaked at 9.7 GB,
with blurry clips in which the character changed.
