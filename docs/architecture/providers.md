# Providers

Each pipeline step talks to one interface; implementations are local (default) or cloud (opt-in per
node). The provider is a node's `provider` param ([nodes](pipeline.md#nodes)); switching it never
changes the node's inputs or outputs.

## Interfaces and implementations

| Step | Interface | Local (default) | Cloud, live | Cloud, recorded fixtures only |
| --- | --- | --- | --- | --- |
| `script` | `LLMProvider` | Ollama | — | — |
| `keyframes` | `ImageProvider` | mflux (FLUX.2 klein 4B; FLUX.1 schnell) | — | fal and Replicate (FLUX.1 schnell) |
| `depth` | `DepthProvider` | Depth Anything V2 | — | — |
| `motion` | `MotionProvider` | Depth parallax + ffmpeg; LTX-2.3 (ltx-2-mlx) for `motion: video` scenes | — | fal (Kling O3, Veo 3 Fast), Replicate (Kling 2.6) |
| `frame-critic` | `VisionProvider` | Qwen3-VL 8B (Ollama) | — | — |
| `voice` | `VoiceProvider` | Kokoro (mlx-audio) | ElevenLabs, free monthly tier | — |
| `subtitles` | `TranscribeProvider` | mlx-whisper | — | — |

`assemble` is plain ffmpeg and has no interface.

A node's `provider` param names one by id (`reelforge/modules/workflows/domain/providers.py`, `PROVIDERS`): `ollama`; `qwen3-vl`;
`flux2-klein`, `mflux`, `fal-flux`, `replicate-flux`; `depth-anything`; `parallax`, `fal-kling`, `fal-veo`,
`replicate-kling` (and `ltx-video`, loaded when the motion node's `video` param is on); `kokoro`,
`elevenlabs`; `whisper`.

## Provider status

| Status | Meaning | README label |
| --- | --- | --- |
| Local | Runs on the Mac, default | Local |
| Live | Called for real during development and the demo | Verified live |
| Fixture-tested | Written from the official API docs; tests replay recorded responses; never called with a key | Ready to connect |

No provider moves to "Live" through paid usage or one-time trial credits
([vision](../product/vision.md#principles)).

## Model licences

Weights are not part of the repository; they are downloaded on first use and keep their own licences.
Check a model's licence before using its output commercially.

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

## Cloud adapter shape

Long-running cloud generations are asynchronous on every provider. An adapter:

1. Submits the request and receives a request id.
2. Polls the status endpoint (or accepts a webhook when the API is reachable from the internet)
   with backoff, reporting progress to the step.
3. Downloads the result into the step's artifact folder.
4. Maps provider errors to `transient` (retry with backoff) or `permanent` (fail the step with the
   provider's message).

Cloud adapters live in `apps/api/reelforge/modules/providers/infra/cloud/`, with the shared
submit, poll and retry helpers in `polling.py` and the `CloudError` they raise in the module's
`errors.py`. An HTTP 408, 429 or 5xx, or a dropped connection, is
retried; any other 4xx fails at once. A generation that fails on the provider's side is resubmitted
only when the provider marks it retryable (fal `error_type`, Replicate `E1000` and `E6716`).

Known limits, from the API references:

- Keyframes are sent inline as data URIs, because there is no public file host and webhooks are out
  of scope. Replicate recommends a hosted URL above 256 KB, and Veo accepts images up to 8 MB.
- Video models accept fixed durations (Kling O3 3–15 s, Veo 3 Fast 4, 6 or 8 s, Kling 2.6 on
  Replicate 5 or 10 s). A clip is rounded up to the next one, and a scene longer than the maximum
  fails with a message. The depth map is unused: the model moves the camera itself.
- Progress inside a generation is not reported; the step sees one result per scene.

### ElevenLabs

Text to speech is one synchronous request that returns the audio, so it uses only `jobs.request()`
(retries) and skips steps 1–2.

- `POST /v1/text-to-speech/{voice_id}?output_format=pcm_24000`
  ([reference](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)): raw mono 16-bit
  PCM at 24 kHz, the rate Kokoro uses, so the `voice` step writes the same WAV either way.
  44.1 kHz PCM needs the paid Pro tier and is never requested.
- Model `eleven_flash_v2_5`: half a credit per character, so the free tier's 10,000 monthly
  credits speak about 20,000 characters. Voice `JBFqnCBsd6RMkjVDRZzb`, the premade voice in the
  reference's example.
- A bad key (401), exhausted quota or invalid text (422) fails the step with ElevenLabs' message.
- Verified live on the free tier on 2026-12-10: two sentences (73 characters) came back as
  little-endian 16-bit mono PCM at 24 kHz, 1.76 s and 2.93 s of speech in 1.20 s and 0.38 s.

## Recorded fixtures

- Fixtures live in `apps/api/tests/fixtures/<provider>/` and are built from the examples in each
  provider's official API reference, with the source URL in the file's `_source` field (JSON has no
  comments). Ids and media URLs are example values. Where the reference gives a field but no
  example (fal `error`, Replicate `error`), the fixture says so in `_source`.
- Tests replay submit → status (queued, in progress, completed, failed) → result download, with no
  network and no API key. `apps/api/tests/conftest.py` blocks socket connections and unsets the
  cloud keys for every test.
- An adapter's fixtures are updated in the same change as the adapter.
- Error responses the reference does not show may be recorded from a real call that uses no key
  (an invalid key, a request missing a field); the fixture says so in `_source`.

## Keys

A cloud provider is runnable only while its key is set: a workflow that names one without its key
fails [validation](pipeline.md#format) with one line naming the variable. fal and Replicate stay
"Ready to connect" until they really run.

Cloud keys come from environment variables (`ELEVENLABS_API_KEY`, `FAL_KEY`,
`REPLICATE_API_TOKEN`) loaded from a git-ignored `.env` by `bun run start`. `turbo.json` lists
them under `passThroughEnv`, because Turborepo hides any other variable from a task. `.env.example`
has the names with empty values. A job that selects a cloud provider without its key fails at creation, not mid-run: the API
answers `422` when `ELEVENLABS_API_KEY` is not in its environment. The worker is a separate process
and calls the provider, so it needs the key in its environment too.
