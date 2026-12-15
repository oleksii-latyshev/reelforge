# Vision

Reelforge turns a topic into a 30–45 second vertical video — script, keyframes, motion, English
voice-over and subtitles — generated on a 16 GB Apple Silicon laptop for $0. The generation is a
workflow of nodes that you can see, change and run from a canvas, and that other tools and agents
can drive over HTTP, webhooks and MCP.

## Who it is for

- **The owner's portfolio.** It demonstrates production work with generative models for video,
  images and voice: chaining models into an editable workflow, long-running async jobs, a provider
  abstraction over local and cloud backends (fal, Replicate, ElevenLabs), agent integration over
  MCP, and working inside a hard memory budget.
- **Anyone with an Apple Silicon Mac** who wants a short explainer video without paying for APIs.

## Principles

- **Local by default, $0 to run.** Every node has a local implementation that is the default, and
  every template runs for $0. A cloud provider is opt-in: it runs only for a node where the user
  picked it and only when the user has set its key. Nothing defaults to a paid call, no one-time
  trial credits, and CI and tests never call a cloud API.
- **One heavy model in memory at a time.** Steps run in sequence; each loads its model, processes
  every scene, and unloads before the next step starts ([pipeline](../architecture/pipeline.md)).
- **Cloud-ready without spending.** Cloud adapters (fal for Kling, Veo and Flux; Replicate) are
  written against the official API docs and tested on recorded responses. The README marks which
  providers ran live and which are "ready to connect".
- **Resumable and observable.** Every step writes its output to disk and records time and peak
  memory; a failed job restarts from the failed step.
- **Honest numbers.** Timings, memory and quality comparisons in the docs come from measurements on
  the owner's machine, never from vendor claims.

## Non-goals

- Requiring a paid API for any workflow, or using trial credits.
- Running heavy nodes in parallel: 16 GB holds one heavy model, so the scheduler runs them one at
  a time.
- Running models in Docker (Docker on macOS has no GPU access).
- Lip-sync and talking heads.
- Languages other than English for the voice-over.
- Multi-user hosting, accounts, billing.
- Training or fine-tuning base models (a character LoRA is the most considered, see
  [roadmap](roadmap.md) stage 6).
