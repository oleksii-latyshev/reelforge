# Model benchmarks

How long each local model takes and how much memory it needs on the target machine. The model,
quantisation and keyframe choices in [decisions](../decisions.md) rest on these numbers.

## Method

`apps/api/scripts/benchmark_models.py` runs each model once on one representative input, one model
at a time. It is a standalone [uv script](https://docs.astral.sh/uv/guides/scripts/) with its own
dependencies, so CI never installs or imports the Apple-Silicon-only libraries it uses.

| Model | Library | Input | Output |
| --- | --- | --- | --- |
| Qwen3 8B, Gemma 3 | Ollama, `/api/generate` with a JSON schema, thinking off | Script prompt for one topic | `script.json` |
| FLUX.1 schnell, 4-bit (`mflux-community/flux-1-schnell-mflux-q4`) | mflux, 4 steps | One image prompt at 576×1024 and 720×1280 | Two keyframes |
| Depth Anything V2 Small | transformers on PyTorch MPS | The 720×1280 keyframe | Depth map |
| Kokoro 82M | mlx-audio, voice `af_heart` | Seven sentences of narration (about 30 s) | WAV |
| Whisper large-v3-turbo | mlx-whisper, word timestamps | The Kokoro WAV | Word timings |

Each model runs in its own child process, so it is fully released before the next one starts.

- **Load** is the time to load the weights into memory; **Run** is inference on the input;
  **Wall** is the whole child process, including Python imports.
- **Peak memory** is the process's lifetime peak physical footprint (`proc_pid_rusage`,
  `ri_lifetime_max_phys_footprint`): what Activity Monitor shows as Memory, including Metal
  allocations in unified memory. For Ollama it is read from the process that serves the model
  (`llama-server` in Ollama 0.40), as the larger of that footprint and the resident size, because
  Ollama maps some models' weights from the file and those pages are not in the footprint. The
  model is unloaded with `keep_alive: 0` afterwards.
- Weights are already downloaded before a run, so no time is download time. Nothing else heavy
  runs during the benchmark; Ollama must have no model loaded when it starts.

```bash
ollama serve   # in another terminal, if Ollama is not running
uv run --script apps/api/scripts/benchmark_models.py
```

`--only` runs a subset (`depth` needs `flux` output, `whisper` needs `kokoro` output in the same
`--out` folder). Outputs and `results.json` go to `jobs/benchmarks/<timestamp>/`.

## Results

Pending: the first run on the target machine has not happened yet. The table, the machine and the
date go here from that run's output.
