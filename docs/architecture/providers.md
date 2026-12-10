# Providers

Each pipeline step talks to one interface; implementations are local (default) or cloud (opt-in per
job). Switching a provider never changes the step's inputs or outputs.

## Interfaces and implementations

| Step | Interface | Local (default) | Cloud, live | Cloud, recorded fixtures only |
| --- | --- | --- | --- | --- |
| `script` | `LLMProvider` | Ollama | — | — |
| `keyframes` | `ImageProvider` | mflux (FLUX.1 schnell) | — | fal and Replicate (FLUX.1 schnell) |
| `depth` | `DepthProvider` | Depth Anything V2 | — | — |
| `motion` | `MotionProvider` | Depth parallax + ffmpeg; LTX-Video via ComfyUI | — | fal (Kling O3, Veo 3 Fast), Replicate (Kling 2.6) |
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

The fal and Replicate adapters live in `apps/api/src/reelforge/providers/cloud/`, with the shared
submit, poll and retry helpers in `jobs.py`. An HTTP 408, 429 or 5xx, or a dropped connection, is
retried; any other 4xx fails at once. A generation that fails on the provider's side is resubmitted
only when the provider marks it retryable (fal `error_type`, Replicate `E1000` and `E6716`).

Known limits, from the API references:

- Keyframes are sent inline as data URIs, because there is no public file host and webhooks are out
  of scope. Replicate recommends a hosted URL above 256 KB, and Veo accepts images up to 8 MB.
- Video models accept fixed durations (Kling O3 3–15 s, Veo 3 Fast 4, 6 or 8 s, Kling 2.6 on
  Replicate 5 or 10 s). A clip is rounded up to the next one, and a scene longer than the maximum
  fails with a message. The depth map is unused: the model moves the camera itself.
- Progress is not reported to the step yet; the step sees one result per scene.

## Recorded fixtures

- Fixtures live in `apps/api/tests/fixtures/<provider>/` and are built from the examples in each
  provider's official API reference, with the source URL in the file's `_source` field (JSON has no
  comments). Ids and media URLs are example values. Where the reference gives a field but no
  example (fal `error`, Replicate `error`), the fixture says so in `_source`.
- Tests replay submit → status (queued, in progress, completed, failed) → result download, with no
  network and no API key. `apps/api/tests/conftest.py` blocks socket connections and unsets the
  cloud keys for every test.
- An adapter's fixtures are updated in the same change as the adapter.

## Keys

Cloud keys come from environment variables (`ELEVENLABS_API_KEY`, `FAL_KEY`,
`REPLICATE_API_TOKEN`) loaded from a git-ignored `.env`; `.env.example` lists the names with empty
values. A job that selects a cloud provider without its key fails at creation, not mid-run.
