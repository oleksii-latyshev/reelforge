# Decisions

Settled choices, why they were made and what was rejected. Details live in the linked documents. To
change a decision, edit its row in the same change; git keeps the history.

| Topic | Decision | Why | Rejected |
| --- | --- | --- | --- |
| Where models run | Natively on the Mac (Ollama, MLX, PyTorch MPS, ComfyUI) ([pipeline](architecture/pipeline.md)) | $0 to run; Docker on macOS has no GPU access | Docker for models (CPU only, far too slow), paid cloud APIs |
| Budget | $0: local models plus ElevenLabs on its free monthly tier ([vision](product/vision.md#principles)) | The project must not cost money to build or demo | One-time trial credits (gone after the demo, cannot be reproduced), paid APIs |
| fal, Replicate, Kling, Veo | Adapters written from the API docs, tested on recorded responses, labelled "Ready to connect" ([providers](architecture/providers.md)) | Shows the integration work the target roles ask for without spending | Dropping them (loses the provider abstraction story), live calls on trial credits |
| Memory strategy | One heavy model in memory at a time; each step processes all scenes, then unloads ([pipeline](architecture/pipeline.md#model-manager)) | 16 GB unified memory holds one large model next to the OS and a browser | Per-scene model switching (reloads dominate), models in parallel (does not fit) |
| Default scene motion | Depth parallax rendered with ffmpeg; LTX-Video only for scenes marked `video` | Seconds per scene and a cinematic look; local video models take minutes per clip on an M1 Pro | AI video for every scene (too slow), static images (looks like a slideshow) |
| Voice | Kokoro locally; ElevenLabs as the optional live cloud provider; English only | Kokoro is small, fast and natural in English; ElevenLabs has a free monthly tier | XTTS-v2 (non-commercial licence), multilingual voice-over (weak local options) |
| Backend | Python, FastAPI, SQLite queue, a separate worker process ([overview](architecture/overview.md)) | Every local model has a Python API; one worker matches one-model-at-a-time; no extra infrastructure | Node backend (models are Python), Redis/Celery (unneeded infrastructure), Tauri desktop shell (no speed gain, packaging Python is hard) |
| Frontend | React + Vite, SSE for progress | A small client with no server rendering; SSE fits a one-way status stream | Next.js (server rendering not needed), WebSocket (two-way not needed) |
| Visual design | Apple-style light interface: system font, white cards on `#F5F5F7`, one blue `#0071E3` for action ([design](product/design.md)) | Familiar on the Mac the product runs on; quiet chrome keeps attention on the reel | A component library (a dependency for a few screens), a dark media-editor look (harder to read in docs and screenshots) |
| Monorepo | Bun workspaces + Turborepo; the Python package has a thin `package.json` calling `uv run --frozen`; one uv workspace at the root ([repository](engineering/repository.md#workspace-tasks)) | One `verify` for both languages, same task names everywhere | Separate repositories, Turborepo's experimental uv support |
| Tooling | Biome for TS/JSON/CSS, Ruff + mypy strict for Python, Lefthook pre-commit, GitHub Actions CI | Fast single tools per language; the same checks locally and in CI | ESLint + Prettier (two tools, slower) |
| Licence | Apache-2.0 for the code; model weights keep their own licences ([README](../README.md#licence)) | Permissive and widely recognised, with an explicit patent grant; matches most of the models used (Flux schnell, Kokoro, Depth Anything V2 Small, Qwen3). Weights are downloaded at run time, never committed, so their terms do not bind the code | MIT (no patent grant) |
