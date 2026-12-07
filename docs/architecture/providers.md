# Providers

Each pipeline step talks to one interface; implementations are local (default) or cloud (opt-in per
job). Switching a provider never changes the step's inputs or outputs.

## Interfaces and implementations

| Step | Interface | Local (default) | Cloud, live | Cloud, recorded fixtures only |
| --- | --- | --- | --- | --- |
| `script` | `LLMProvider` | Ollama | — | — |
| `keyframes` | `ImageProvider` | mflux (FLUX.1 schnell) | — | fal (Flux), Replicate |
| `depth` | `DepthProvider` | Depth Anything V2 | — | — |
| `motion` | `MotionProvider` | Depth parallax + ffmpeg; LTX-Video via ComfyUI | — | fal (Kling, Veo), Replicate |
| `voice` | `VoiceProvider` | Kokoro (mlx-audio) | ElevenLabs, free monthly tier | — |
| `subtitles` | `TranscribeProvider` | mlx-whisper | — | — |

`assemble` is plain ffmpeg and has no interface.

## Provider status

| Status | Meaning | README label |
| --- | --- | --- |
| Local | Runs on the Mac, default | Local |
| Live | Called for real during development and the demo | Verified live |
| Fixture-tested | Written from the official API docs; tests replay recorded responses; never called with a key | Ready to connect |

No provider moves to "Live" through paid usage or one-time trial credits
([vision](../product/vision.md#principles)).

## Cloud adapter shape

Long-running cloud generations are asynchronous on every provider. An adapter:

1. Submits the request and receives a request id.
2. Polls the status endpoint (or accepts a webhook when the API is reachable from the internet)
   with backoff, reporting progress to the step.
3. Downloads the result into the step's artifact folder.
4. Maps provider errors to `transient` (retry with backoff) or `permanent` (fail the step with the
   provider's message).

## Recorded fixtures

- Fixtures live in `apps/api/tests/fixtures/<provider>/` and are built from the examples in each
  provider's official API reference, with the source URL noted in a comment.
- Tests replay submit → status (queued, in progress, completed, failed) → result download, with no
  network and no API key.
- An adapter's fixtures are updated in the same change as the adapter.

## Keys

Cloud keys come from environment variables (`ELEVENLABS_API_KEY`, `FAL_KEY`,
`REPLICATE_API_TOKEN`) loaded from a git-ignored `.env`; `.env.example` lists the names with empty
values. A job that selects a cloud provider without its key fails at creation, not mid-run.
