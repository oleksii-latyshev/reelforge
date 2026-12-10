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

Short synchronous calls skip steps 1–2: one request returns the result. Adapters live in
`apps/api/src/reelforge/providers/cloud/` and raise `TransientError` or `PermanentError` from
`providers/cloud/errors.py`; HTTP 429 and 5xx, timeouts and connection errors are transient,
every other failure is permanent. An adapter retries transient errors itself before giving up.

### ElevenLabs

- `POST /v1/text-to-speech/{voice_id}?output_format=pcm_24000`
  ([reference](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)): raw mono 16-bit
  PCM at 24 kHz, the rate Kokoro uses, so the `voice` step writes the same WAV either way.
  44.1 kHz PCM needs the paid Pro tier and is never requested.
- Model `eleven_flash_v2_5`: half a credit per character, so the free tier's 10,000 monthly
  credits speak about 20,000 characters. Voice `JBFqnCBsd6RMkjVDRZzb`, the premade voice in the
  reference's example.
- Three attempts per scene, 1 s and 2 s apart. A bad key (401), exhausted quota or invalid text
  (422) fails the step with ElevenLabs' message.
- Verified live on the free tier on 2026-12-10: two sentences (73 characters) came back as
  little-endian 16-bit mono PCM at 24 kHz, 1.76 s and 2.93 s of speech in 1.20 s and 0.38 s.

## Recorded fixtures

- Fixtures live in `apps/api/tests/fixtures/<provider>/` and are built from the examples in each
  provider's official API reference, with the source URL noted in a comment.
- Tests replay submit → status (queued, in progress, completed, failed) → result download, with no
  network and no API key.
- An adapter's fixtures are updated in the same change as the adapter.
- Error responses the reference does not show may be recorded from a real call that uses no key
  (an invalid key, a request missing a field); the fixture says so in its `source`.

## Keys

Cloud keys come from environment variables (`ELEVENLABS_API_KEY`, `FAL_KEY`,
`REPLICATE_API_TOKEN`) loaded from a git-ignored `.env`; `.env.example` lists the names with empty
values. A job that selects a cloud provider without its key fails at creation, not mid-run.
