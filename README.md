# Reelforge

Type a topic, such as "Why cats always land on their feet", and get a short vertical video about it:
written, drawn, voiced and subtitled by AI on your own Mac, for $0.

macOS · Apple Silicon · 16 GB of memory is enough · no account or API key

**[See how it works](https://oleksii-latyshev.github.io/reelforge/)** ·
**[Try the demo in your browser](https://oleksii-latyshev.github.io/reelforge/demo/)**

![A finished video in the app: the time and memory of every step, and the scenes with their narration](docs/media/app/finished-video.webp)

## Videos it made

| [![Octopus](docs/media/gallery/octopus.jpg)](docs/media/gallery/octopus.mp4) | [![Honey](docs/media/gallery/honey.jpg)](docs/media/gallery/honey.mp4) | [![Lightning](docs/media/gallery/lightning.jpg)](docs/media/gallery/lightning.mp4) | [![Tardigrades](docs/media/gallery/tardigrade.jpg)](docs/media/gallery/tardigrade.mp4) |
| :---: | :---: | :---: | :---: |
| Why octopuses have three hearts | Why honey never spoils | How lightning forms inside a storm cloud | How tardigrades survive in space |

Click a picture to watch. Each took about 10 minutes on a MacBook Pro with an M1 Pro and 16 GB, with
no manual step. They were drawn by FLUX.1 schnell, the image model used before FLUX.2 klein.

## Features

- **One sentence in, a video out** — 30–45 seconds with a story, a voice and subtitles
- **The same character in every scene** — it is drawn once, and every scene starts from that picture
- **Free and local** — the models run on your Mac; a cloud service is used only if you choose it and
  add your own key
- **Fix one scene, not the whole video** — draw a scene again with your own description
- **Nothing is lost** — a stopped video goes on from the step where it stopped
- **AI critics** — one reviews the script, another looks for badly drawn frames; how often they are
  right is [measured](docs/engineering/benchmarks.md#frame-critic)
- **Your own workflow** — add, remove and connect steps, then save or share the result
- **Works with AI assistants** — Claude and others can order videos
  [through MCP](docs/architecture/overview.md#mcp-server)

![The workflow editor: the steps of a video as connected blocks](docs/media/app/workflow-editor.webp)

## How it works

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

The models take turns in memory, so models that would never fit together run on a 16 GB laptop.
What each step does and why: [pipeline](docs/architecture/pipeline.md#steps).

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

The app stays responsive while a separate worker makes the video and reports its progress. Details:
[architecture](docs/architecture/overview.md).

## Run it locally

Requires a Mac with Apple Silicon, 16 GB of memory and [mise](https://mise.jdx.dev)
(`brew install mise`).

```bash
git clone https://github.com/oleksii-latyshev/reelforge.git && cd reelforge && mise run start
```

This installs everything and starts the app at <http://localhost:5173>. The first video takes longer,
because the models download. More: [local setup](docs/engineering/repository.md#local-setup).

## Documentation

| | |
| :--- | :--- |
| [Vision](docs/product/vision.md) · [Roadmap](docs/product/roadmap.md) · [Design](docs/product/design.md) | what it is, what is next, how it looks |
| [Architecture](docs/architecture/overview.md) · [Pipeline](docs/architecture/pipeline.md) · [Providers](docs/architecture/providers.md) · [Benchmarks](docs/engineering/benchmarks.md) | how it runs, with which models, how fast |
| [Code requirements](CODE_REQUIREMENTS.md) · [`docs/engineering/`](docs/engineering) | how code is written: layers, Effect, Python, tests |
| [Contributing](CONTRIBUTING.md) · [AGENTS.md](AGENTS.md) | issue → PR workflow; entry point for AI coding agents |

## Licence

The code is licensed under [Apache-2.0](LICENSE). The models are downloaded separately and keep
[their own licences](docs/architecture/providers.md#model-licences); check them before using a video
commercially.
