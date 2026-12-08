# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#     "mflux",
#     "mlx-audio",
#     "misaki[en]",
#     "en-core-web-sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl",
#     "mlx-whisper",
#     "torch",
#     "transformers",
#     "pillow",
# ]
# ///
"""Benchmark the local models on this Mac, one model at a time.

Run from the repository root (macOS on Apple Silicon only; CI never runs or imports this file):

    uv run --script apps/api/scripts/benchmark_models.py

Each model runs in its own child process, so the model is fully released before the next one
starts and the child's peak memory belongs to that model alone. Ollama models run inside the
Ollama server; their peak is read from the process that serves the model and they are unloaded with
`keep_alive: 0`. Results go to `jobs/benchmarks/<timestamp>/results.json` and a Markdown table is
printed for `docs/engineering/benchmarks.md`.
"""

from __future__ import annotations

import argparse
import ctypes
import json
import os
import platform
import subprocess
import sys
import time
import urllib.request
from collections.abc import Callable
from datetime import datetime
from importlib.metadata import version
from pathlib import Path
from typing import Any

OLLAMA_URL = "http://127.0.0.1:11434"
FLUX_DEFAULT = "mflux-community/flux-1-schnell-mflux-q4"  # pre-quantised 4-bit, not gated
DEPTH_REPO = "depth-anything/Depth-Anything-V2-Small-hf"
KOKORO_REPO = "mlx-community/Kokoro-82M-bf16"
WHISPER_REPO = "mlx-community/whisper-large-v3-turbo"
KEYFRAME_SIZES = [(576, 1024), (720, 1280)]  # width × height, 9:16, multiples of 16
SEED = 42

TOPIC = "Why octopuses have three hearts"
CHARACTER = "a small orange cartoon octopus with large round eyes"
STYLE = "soft 3D illustration, warm light"
IMAGE_PROMPT = (
    f"{CHARACTER}, swimming past a coral reef and pointing at a glowing diagram of its three "
    f"hearts, {STYLE}, vertical composition"
)
NARRATION = (
    "An octopus has three hearts, and each one has a job. "
    "Two small hearts push blood through the gills, where it picks up oxygen. "
    "The third heart sends that fresh blood to the rest of the body. "
    "Octopus blood is blue, because it carries oxygen with copper instead of iron. "
    "Copper blood is thick and hard to pump, so the extra hearts do the heavy lifting. "
    "Strangely, the main heart stops beating while the octopus swims, "
    "which is why it would rather crawl."
)
NARRATION_SENTENCES = [s.strip() for s in NARRATION.split(". ") if s.strip()]
SCRIPT_PROMPT = f"""Write the script for a 30-second vertical explainer video.
Topic: {TOPIC}
Return JSON with: "topic"; "character" (one visual description reused in every image);
"style" (one art style); "scenes": 5 to 7 objects, each with "narration" (one or two spoken
sentences), "image_prompt" (a full text-to-image prompt that repeats the character and style)
and "motion" ("parallax")."""
SCRIPT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "topic": {"type": "string"},
        "character": {"type": "string"},
        "style": {"type": "string"},
        "scenes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "narration": {"type": "string"},
                    "image_prompt": {"type": "string"},
                    "motion": {"type": "string", "enum": ["parallax"]},
                },
                "required": ["narration", "image_prompt", "motion"],
            },
        },
    },
    "required": ["topic", "character", "style", "scenes"],
}

GB = 1024**3


# --- memory -------------------------------------------------------------------------------------


def rusage(pid: int) -> list[int]:
    """Return the `rusage_info_v4` fields of a process (`proc_pid_rusage`, <sys/resource.h>)."""
    libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
    buffer = (ctypes.c_uint64 * 64)()  # rusage_info_v4 is 16 bytes of uuid + 37 uint64 fields
    if libproc.proc_pid_rusage(pid, 4, ctypes.byref(buffer)) != 0:
        raise OSError(f"proc_pid_rusage failed for pid {pid}")
    return [int(field) for field in buffer[2:]]  # skip ri_uuid


def lifetime_peak_footprint(pid: int) -> int:
    """Return the lifetime peak physical footprint of a process in bytes.

    The physical footprint is what Activity Monitor shows as "Memory"; on Apple Silicon it includes
    the process's Metal (GPU) allocations in unified memory.
    """
    return rusage(pid)[28]  # ri_lifetime_max_phys_footprint


def resident_size(pid: int) -> int:
    """Return the resident size of a process in bytes, including file-mapped pages."""
    return rusage(pid)[6]  # ri_resident_size


def ollama_runner_pids() -> list[int]:
    # Ollama 0.40 serves each loaded model from a `llama-server` child; older versions from
    # `ollama runner`.
    pattern = "ollama runner|lib/ollama/llama-server"
    result = subprocess.run(["pgrep", "-f", pattern], capture_output=True, text=True)
    return [int(pid) for pid in result.stdout.split()]


# --- Ollama -------------------------------------------------------------------------------------


def ollama(path: str, body: dict[str, Any] | None = None, timeout: float = 900) -> dict[str, Any]:
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(
        f"{OLLAMA_URL}{path}", data=data, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        result: dict[str, Any] = json.loads(response.read())
        return result


def bench_ollama(model: str, out: Path) -> dict[str, Any]:
    if ollama("/api/ps")["models"]:
        raise RuntimeError("Ollama already has a model loaded; unload it first (ollama stop).")
    try:
        start = time.perf_counter()
        ollama("/api/generate", {"model": model, "keep_alive": "5m"})  # load only
        load_s = time.perf_counter() - start
        running = ollama("/api/ps")["models"][0]
        start = time.perf_counter()
        response = ollama(
            "/api/generate",
            {
                "model": model,
                "prompt": SCRIPT_PROMPT,
                "format": SCRIPT_SCHEMA,
                "think": False,
                "stream": False,
                "keep_alive": "5m",
                "options": {"seed": SEED, "temperature": 0.7, "num_ctx": 4096},
            },
        )
        run_s = time.perf_counter() - start
        # Ollama maps some models' weights from the file; those pages count as resident but
        # not in the footprint, so take the larger of the two while the model is still loaded.
        pids = ollama_runner_pids()
        peak = max(
            (max(lifetime_peak_footprint(pid), resident_size(pid)) for pid in pids), default=0
        )
    finally:
        ollama("/api/generate", {"model": model, "keep_alive": 0})
    text = response["response"]
    (out / f"script-{model.replace(':', '-')}.json").write_text(text)
    try:
        scenes = len(json.loads(text)["scenes"])
    except (ValueError, KeyError, TypeError):
        scenes = -1
    tokens = response["eval_count"]
    return {
        "load_s": load_s,
        "run_s": run_s,
        "peak_bytes": peak,
        "detail": {
            "ollama_size_bytes": running["size"],
            "ollama_size_vram_bytes": running["size_vram"],
            "quantization": running["details"]["quantization_level"],
            "runner_pids": pids,
            "prompt_tokens": response["prompt_eval_count"],
            "output_tokens": tokens,
            "tokens_per_s": tokens / (response["eval_duration"] / 1e9),
            "valid_json_scenes": scenes,
        },
    }


# --- in-process models (run inside a child process) ---------------------------------------------


def timed(load: Callable[[], Any]) -> tuple[Any, float]:
    start = time.perf_counter()
    value = load()
    return value, time.perf_counter() - start


def mlx_peak() -> int:
    import mlx.core as mx

    return int(mx.get_peak_memory())


def bench_flux(out: Path, flux_model: str) -> dict[str, Any]:
    import mlx.core as mx
    from mflux.callbacks.instances.memory_saver import MemorySaver
    from mflux.models.common.config.model_config import ModelConfig
    from mflux.models.flux.variants.txt2img.flux import Flux1

    def load() -> Flux1:
        # A Hugging Face repo or folder saved by `mflux-save`; the quantisation is in the weights.
        model = Flux1(model_config=ModelConfig.schnell(), model_path=flux_model)
        mx.eval(model.parameters())  # weights load lazily otherwise
        return model

    flux, load_s = timed(load)
    # What mflux's own CLI does with --low-ram, keeping the transformer for the next image: drop
    # the text encoders once the prompt is encoded, cap MLX's buffer cache at 1 GB, tile the VAE.
    flux.callbacks.register(MemorySaver(model=flux, keep_transformer=True))
    per_size: dict[str, float] = {}
    peak_per_size: dict[str, int] = {}
    # The first image also encodes the prompt and warms up Metal; the pipeline pays that once per
    # job, so it is timed apart from the per-keyframe times.
    first_width, first_height = KEYFRAME_SIZES[0]
    _, first_s = timed(
        lambda: flux.generate_image(
            seed=SEED + 1,
            prompt=IMAGE_PROMPT,
            num_inference_steps=4,
            width=first_width,
            height=first_height,
        )
    )
    run_s = first_s
    for width, height in KEYFRAME_SIZES:
        mx.reset_peak_memory()
        image, seconds = timed(
            lambda w=width, h=height: flux.generate_image(
                seed=SEED, prompt=IMAGE_PROMPT, num_inference_steps=4, width=w, height=h
            )
        )
        image.save(path=str(out / f"keyframe-{width}x{height}.png"))
        per_size[f"{width}x{height}"] = seconds
        peak_per_size[f"{width}x{height}"] = mlx_peak()
        run_s += seconds
    return {
        "load_s": load_s,
        "run_s": run_s,
        "detail": {
            "model": flux_model,
            "steps": 4,
            "first_image_s": first_s,
            "seconds_per_keyframe": per_size,
            "mlx_peak_bytes_per_keyframe": peak_per_size,
        },
    }


def bench_depth(out: Path) -> dict[str, Any]:
    import torch
    from PIL import Image
    from transformers import pipeline

    width, height = KEYFRAME_SIZES[-1]
    source = out / f"keyframe-{width}x{height}.png"
    if not source.exists():
        raise FileNotFoundError(f"{source} is missing; run the flux benchmark first.")
    image = Image.open(source)
    estimator, load_s = timed(lambda: pipeline("depth-estimation", model=DEPTH_REPO, device="mps"))
    result, run_s = timed(lambda: estimator(image))
    torch.mps.synchronize()
    result["depth"].save(out / "depth.png")
    return {
        "load_s": load_s,
        "run_s": run_s,
        "detail": {
            "model": DEPTH_REPO,
            "input": f"{width}x{height}",
            "mps_driver_peak_bytes": torch.mps.driver_allocated_memory(),
        },
    }


def bench_kokoro(out: Path) -> dict[str, Any]:
    import mlx.core as mx
    import numpy as np
    from mlx_audio.audio_io import write
    from mlx_audio.tts.utils import load

    model, load_s = timed(lambda: load(KOKORO_REPO))

    def speak() -> list[Any]:
        # One call per sentence, as the pipeline makes one WAV per scene; memory grows with the
        # length of a single call.
        return [
            r.audio
            for sentence in NARRATION_SENTENCES
            for r in model.generate(text=sentence, voice="af_heart", lang_code="a")
        ]

    chunks, run_s = timed(speak)
    audio = np.array(mx.concatenate(chunks, axis=0))
    sample_rate = model.sample_rate
    write(out / "voice.wav", audio, sample_rate)
    audio_s = len(audio) / sample_rate
    return {
        "load_s": load_s,
        "run_s": run_s,
        "detail": {
            "model": KOKORO_REPO,
            "voice": "af_heart",
            "audio_s": audio_s,
            "real_time_factor": run_s / audio_s,
            "mlx_peak_bytes": mlx_peak(),
        },
    }


def bench_whisper(out: Path) -> dict[str, Any]:
    import mlx.core as mx
    from mlx_whisper.transcribe import ModelHolder, transcribe

    source = out / "voice.wav"
    if not source.exists():
        raise FileNotFoundError(f"{source} is missing; run the kokoro benchmark first.")
    _, load_s = timed(lambda: ModelHolder.get_model(WHISPER_REPO, mx.float16))
    result, run_s = timed(
        lambda: transcribe(str(source), path_or_hf_repo=WHISPER_REPO, word_timestamps=True)
    )
    (out / "subtitles.json").write_text(json.dumps(result["segments"], indent=2))
    words = sum(len(segment.get("words", [])) for segment in result["segments"])
    return {
        "load_s": load_s,
        "run_s": run_s,
        "detail": {
            "model": WHISPER_REPO,
            "words": words,
            "text": result["text"].strip(),
            "mlx_peak_bytes": mlx_peak(),
        },
    }


# --- orchestration ------------------------------------------------------------------------------

BENCHMARKS = ["qwen3:8b", "gemma3:12b", "flux", "depth", "kokoro", "whisper"]


def run_child(name: str, out: Path, flux_model: str) -> dict[str, Any]:
    if ":" in name:
        result = bench_ollama(name, out)
    else:
        runners: dict[str, Callable[[], dict[str, Any]]] = {
            "flux": lambda: bench_flux(out, flux_model),
            "depth": lambda: bench_depth(out),
            "kokoro": lambda: bench_kokoro(out),
            "whisper": lambda: bench_whisper(out),
        }
        result = runners[name]()
        result["peak_bytes"] = lifetime_peak_footprint(os.getpid())
    return result


def machine() -> dict[str, str]:
    def sysctl(key: str) -> str:
        return subprocess.run(["sysctl", "-n", key], capture_output=True, text=True).stdout.strip()

    packages = ["mlx", "mflux", "mlx-audio", "mlx-whisper", "torch", "transformers"]
    ollama_version = ollama("/api/version")["version"]
    return {
        "chip": sysctl("machdep.cpu.brand_string"),
        "memory_gb": str(int(sysctl("hw.memsize")) // GB),
        "macos": platform.mac_ver()[0],
        "python": platform.python_version(),
        "ollama": ollama_version,
        **{package: version(package) for package in packages},
    }


def table(results: list[dict[str, Any]]) -> str:
    lines = [
        "| Model | Load (s) | Run (s) | Wall (s) | Peak memory (GB) | Notes |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for r in results:
        if "error" in r:
            lines.append(f"| {r['name']} | — | — | — | — | failed: {r['error']} |")
            continue
        lines.append(
            f"| {r['name']} | {r['load_s']:.1f} | {r['run_s']:.1f} | {r['wall_s']:.1f} "
            f"| {r['peak_bytes'] / GB:.2f} | {notes(r)} |"
        )
    return "\n".join(lines)


def notes(r: dict[str, Any]) -> str:
    d = r["detail"]
    if "tokens_per_s" in d:
        return (
            f"{d['quantization']}, {d['output_tokens']} tokens at {d['tokens_per_s']:.1f} "
            f"tok/s, scenes in valid JSON: {d['valid_json_scenes']}"
        )
    if "seconds_per_keyframe" in d:
        sizes = ", ".join(f"{size}: {s:.1f} s" for size, s in d["seconds_per_keyframe"].items())
        return f"first image {d['first_image_s']:.1f} s; then per keyframe {sizes}"
    if "real_time_factor" in d:
        return f"{d['audio_s']:.1f} s of audio, real-time factor {d['real_time_factor']:.2f}"
    if "words" in d:
        return f"{d['words']} words with timestamps"
    return f"input {d['input']}"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", nargs="+", choices=BENCHMARKS, default=BENCHMARKS)
    parser.add_argument("--out", type=Path)
    parser.add_argument(
        "--flux-model",
        default=FLUX_DEFAULT,
        help="Hugging Face repo or folder with FLUX.1 schnell weights saved by mflux-save",
    )
    parser.add_argument("--child", help=argparse.SUPPRESS)
    args = parser.parse_args()

    if args.child:
        print(json.dumps(run_child(args.child, args.out, args.flux_model)))
        return

    out = args.out or Path("jobs/benchmarks") / datetime.now().strftime("%Y%m%d-%H%M%S")
    out.mkdir(parents=True, exist_ok=True)
    info = machine()
    print(json.dumps(info, indent=2), file=sys.stderr)
    results: list[dict[str, Any]] = []
    for name in args.only:
        print(f"→ {name}", file=sys.stderr)
        start = time.perf_counter()
        child = subprocess.run(
            [
                sys.executable,
                __file__,
                "--child",
                name,
                "--out",
                str(out),
                "--flux-model",
                args.flux_model,
            ],
            capture_output=True,
            text=True,
        )
        wall_s = time.perf_counter() - start
        if child.returncode != 0:
            error = child.stderr.strip().splitlines()[-1] if child.stderr.strip() else "no output"
            print(child.stderr, file=sys.stderr)
            results.append({"name": name, "error": error})
            continue
        result = json.loads(child.stdout.strip().splitlines()[-1])
        results.append({"name": name, "wall_s": wall_s, **result})
        print(
            f"  {result['load_s']:.1f} s load, {result['run_s']:.1f} s run, "
            f"{wall_s:.1f} s wall, {result['peak_bytes'] / GB:.2f} GB peak",
            file=sys.stderr,
        )

    report = {
        "date": datetime.now().isoformat(timespec="seconds"),
        "machine": info,
        "results": results,
    }
    (out / "results.json").write_text(json.dumps(report, indent=2))
    print(table(results))
    print(f"\nOutputs in {out}", file=sys.stderr)


if __name__ == "__main__":
    main()
