# Open questions

Decisions still to make. When one is settled, record it in [decisions.md](decisions.md) or the
relevant doc and remove it here.

| # | Question | Options | Leaning | Needed by |
| --- | --- | --- | --- | --- |
| 1 | **Peak-memory limit for a run** | A fixed limit the model manager enforces | Set from stage 1 benchmarks, leaving room for the OS and a browser | Stage 3 |
| 2 | **Image model** | FLUX.1 schnell 4-bit · Z-Image Turbo · SDXL Lightning | Flux schnell if a keyframe takes under ~2 min and fits memory | Stage 1 |
| 3 | **Script LLM** | Qwen3 8B · Gemma 3 · Llama 3.1 8B | The one that returns valid `script.json` most often | Stage 2 |
| 4 | **Background music** | MusicGen in the MVP · later · never | Later | Stage 2 |
| 5 | **Demo hosting** | Video and gallery in the README only · a static gallery page | README only | Stage 9 |
| 6 | **Licence** | MIT · Apache-2.0 | MIT (check every bundled model's licence first) | Before the repository goes public |
