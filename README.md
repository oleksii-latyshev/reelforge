# Reelforge

Turn a topic into a 30–45 second vertical video (script, pictures, motion, an English voice and
subtitles) made on your own 16 GB Apple Silicon Mac, for $0.

macOS · Apple Silicon · local models by default · resumable jobs · a workflow editor for the steps

**[See how it works](https://oleksii-latyshev.github.io/reelforge/)** ·
**[Try the demo](https://oleksii-latyshev.github.io/reelforge/demo/)**, which replays recorded runs
in the browser.

| [![Octopus](docs/media/gallery/octopus.jpg)](docs/media/gallery/octopus.mp4) | [![Honey](docs/media/gallery/honey.jpg)](docs/media/gallery/honey.mp4) | [![Lightning](docs/media/gallery/lightning.jpg)](docs/media/gallery/lightning.mp4) | [![Tardigrades](docs/media/gallery/tardigrade.jpg)](docs/media/gallery/tardigrade.mp4) |
| --- | --- | --- | --- |
| Why octopuses have three hearts | Why honey never spoils | How lightning forms inside a storm cloud | How tardigrades survive in space |
| 39.6 s · 6 scenes · 10.3 min | 42.0 s · 6 scenes · 10.7 min | 37.9 s · 6 scenes · 10.2 min | 46.7 s · 7 scenes · 9.2 min |

Made with local models (FLUX.1 schnell drew the pictures) and no manual step on a MacBook Pro, M1 Pro, 16 GB, peaking at
10.7 GB. Click a frame to watch.

## Features

- **Topic to video**: a local language model writes the scenes, FLUX draws them, depth parallax
  moves them, Kokoro reads the script and Whisper times the subtitles
- **Local and free by default**: Ollama, MLX and ffmpeg run on the Mac; a cloud provider runs only
  when you pick it and set its key ([providers](docs/architecture/providers.md))
- **Fits in 16 GB**: one heavy model in memory at a time
  ([benchmarks](docs/engineering/benchmarks.md))
- **Resumable jobs**: a failed job resumes from the failed step; one scene can be drawn again, or the
  video made again from any step on
- **Several topics at once**: they wait in a queue and run one after another
- **Your own workflow**: the steps are a graph you can edit, save and share as a JSON file
- **Agents**: a critic sends the script back up to 3 times and its notes drive the rewrite, though
  its score is not yet a reliable signal ([critic scores](docs/engineering/benchmarks.md#critic-scores));
  a review step waits for your approval
- **Drive it from other agents** through the MCP server
  ([setup](docs/architecture/overview.md#mcp-server))

What is built and what is next: [roadmap](docs/product/roadmap.md).

## How it works

### From topic to video

```mermaid
flowchart TB
  topic(["Topic<br/>one sentence"]) --> script["<b>1 · Script</b><br/>Qwen3 8B"]
  script -- "character, shots,<br/>image prompts" --> keyframes["<b>2 · Keyframes</b><br/>FLUX.2 klein"]
  script -- "narration" --> voice["<b>4 · Voice</b><br/>Kokoro"]
  script -- "exact words" --> subtitles["<b>5 · Subtitles</b><br/>Whisper"]
  keyframes -- "pictures" --> depth["<b>3 · Depth</b><br/>Depth Anything V2"]
  keyframes -- "pictures" --> motion["<b>6 · Motion</b><br/>ffmpeg"]
  depth -- "what is near,<br/>what is far" --> motion
  voice -- "length of<br/>each scene" --> motion
  voice -- "speech" --> subtitles
  motion -- "clips" --> assemble["<b>7 · Assemble</b><br/>ffmpeg"]
  voice -- "speech" --> assemble
  subtitles -- "words with times" --> assemble
  assemble --> video(["Vertical video<br/>1080×1920"])
```

| Step | What it does | Why it is needed |
| --- | --- | --- |
| 1 · Script | Writes the narration, one character and a camera shot for each of 6–8 scenes | Every later step works from this one file |
| 2 · Keyframes | Draws the character once, then every scene from that picture | The character looks the same while its pose and place change |
| 3 · Depth | Works out how far away everything in a picture is | A flat picture can then move like a filmed shot |
| 4 · Voice | Reads the narration aloud, one file per scene | Its length decides how long each clip lasts |
| 5 · Subtitles | Listens to the voice and finds when each word is spoken | The script knows the words but not their times; the captions take the words from the script and only the times from Whisper |
| 6 · Motion | Moves near things further than far ones and adds a camera move | Turns pictures into clips in seconds, where a video model takes minutes per clip |
| 7 · Assemble | Joins the clips and the voice and draws the captions | Makes the finished video |

The models run one at a time, so the whole chain fits in 16 GB. Each step saves its files, so a
failed job goes on from the step where it stopped. Formats and settings:
[pipeline](docs/architecture/pipeline.md).

### What runs it

```mermaid
flowchart LR
  web["Web app<br/>React + Vite"] -- "HTTP: create job,<br/>regenerate scene" --> api["API<br/>FastAPI"]
  api -- "SSE: step events" --> web
  api -- "queue job" --> db[("SQLite<br/>jobs, steps")]
  worker["Worker process"] -- "claim next job" --> db
  worker --> steps["Workflow steps<br/>one model at a time"]
  steps --> local["Local providers<br/>Ollama · mflux · Kokoro · mlx-whisper · ffmpeg"]
  steps -. "opt-in" .-> cloud["Cloud providers<br/>ElevenLabs · fal · Replicate"]
  steps --> files[("jobs/&lt;id&gt;/&lt;step&gt;/")]
```

You ask for a video in the web app; the API puts the job in a queue, and the worker takes it and runs
the seven steps. The API and the worker are separate processes, so a long step never blocks the web
app; progress streams to it over server-sent events. Details:
[architecture](docs/architecture/overview.md).

## Run it locally

Requires Apple Silicon, 16 GB of memory and [mise](https://mise.jdx.dev) (`brew install mise`).

```bash
git clone https://github.com/oleksii-latyshev/reelforge.git && cd reelforge && mise run start
```

mise installs Bun, uv, ffmpeg and Ollama, the dependencies and the script model, then starts the web
app, the API and the worker. The first video takes longer while the models download. Step by step,
the command line, video scenes and checks: [local setup](docs/engineering/repository.md#local-setup).

## Documentation

| | |
| :--- | :--- |
| [Vision](docs/product/vision.md) · [Roadmap](docs/product/roadmap.md) · [Design](docs/product/design.md) | what it is, what is next, how it looks |
| [Architecture](docs/architecture/overview.md) · [Pipeline](docs/architecture/pipeline.md) · [Providers](docs/architecture/providers.md) | runtime structure and contracts |
| [Code requirements](CODE_REQUIREMENTS.md) · [`docs/engineering/`](docs/engineering) | how code is written: layers, Effect, Python, tests |
| [Contributing](CONTRIBUTING.md) · [AGENTS.md](AGENTS.md) | issue → PR workflow; entry point for AI coding agents |

## Licence

The code is licensed under [Apache-2.0](LICENSE). Model weights are not part of the repository; they
are downloaded on first run and keep their own licences:

| Model | Licence |
| --- | --- |
| [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) | Apache-2.0 |
| [FLUX.1 schnell](https://huggingface.co/black-forest-labs/FLUX.1-schnell) | Apache-2.0 |
| [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) | Apache-2.0 (the Base and Large models are non-commercial) |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | Apache-2.0 |
| [Whisper](https://huggingface.co/openai/whisper-large-v3-turbo) | MIT |
| [Qwen3 8B](https://huggingface.co/Qwen/Qwen3-8B) | Apache-2.0 |
| [Gemma 3](https://ai.google.dev/gemma/terms) (LTX-2.3's text encoder) | Gemma Terms of Use, with a prohibited-use policy |
| [LTX-2.3](https://huggingface.co/Lightricks/LTX-2.3) ([4-bit MLX weights](https://huggingface.co/dgrauet/ltx-2.3-mlx-q4)) | [LTX-2 Community License](https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2): free below $10M annual revenue; not for a product that competes with Lightricks; output shared with others must be disclosed as machine-generated |

Check a model's licence before using its output commercially.
