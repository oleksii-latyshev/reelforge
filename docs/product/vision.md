# Vision

Reelforge turns a topic into a 30–45 second vertical video — script, keyframes, motion, English
voice-over and subtitles — generated on a 16 GB Apple Silicon laptop for $0.

## Who it is for

- **The owner's portfolio.** It demonstrates production work with generative models for video,
  images and voice: chaining models, long-running async jobs, a provider abstraction over local and
  cloud backends (fal, Replicate, ElevenLabs), and working inside a hard memory budget.
- **Anyone with an Apple Silicon Mac** who wants a short explainer video without paying for APIs.

## Principles

- **Local by default, $0 to run.** Every step has a local implementation that is the default. No
  paid API calls, no one-time trial credits. The only live cloud service is ElevenLabs on its free
  monthly tier, and it is optional.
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

- Paying for any API or using trial credits.
- Running models in Docker (Docker on macOS has no GPU access).
- Lip-sync and talking heads.
- Languages other than English for the voice-over.
- Multi-user hosting, accounts, billing.
- Training or fine-tuning base models (a character LoRA is the most considered, see
  [roadmap](roadmap.md) stage 6).
