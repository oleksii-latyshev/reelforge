"""Model manager: one model in memory at a time, and each step's wall time and peak memory.

A step declares the model it needs as a factory. The manager creates the model before the step,
unloads it afterwards, also when the step fails, and records the step in `metrics.json`.

Peak memory is measured as `apps/api/scripts/benchmark_models.py` measures a model: the physical
footprint macOS reports, which on Apple Silicon includes Metal (GPU) allocations. This process's
footprint peak is reset when a step starts; an Ollama model is served by its own process, whose
footprint is added while the model is still loaded.
"""

import ctypes
import json
import os
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Literal, Protocol, cast

from reelforge.pipeline.files import write_atomic

GB = 1024**3
# docs/decisions.md, Peak-memory limit.
PEAK_LIMIT = 11 * GB


class Model(Protocol):
    def unload(self) -> None:
        """Release the model from memory; a no-op when nothing is loaded."""
        ...


class NoModel:
    """The model of a step that loads none (motion, assemble)."""

    def unload(self) -> None:
        """Nothing to release."""


@dataclass(frozen=True)
class Step[M: Model]:
    name: str
    model: Callable[[], M]
    run: Callable[[Path, M], object]
    # Steps with the same key run one after another share one load (`Loaded`); None never shares.
    model_key: str | None = None


class Loaded:
    """The one model in memory, kept while the steps that run next need the same one."""

    def __init__(self) -> None:
        self.key: str | None = None
        self.model: Model | None = None

    def get[M: Model](self, key: str, load: Callable[[], M]) -> M:
        if self.key != key or self.model is None:
            self.release()
            self.model, self.key = load(), key
        return cast(M, self.model)

    def release(self) -> None:
        model, self.model, self.key = self.model, None, None
        if model is not None:
            model.unload()


@dataclass(frozen=True)
class StepMetrics:
    status: Literal["done", "failed"]
    seconds: float
    peak_bytes: int


def run_step(step: Step[Any], job_dir: Path, loaded: Loaded | None = None) -> StepMetrics:
    """Load the step's model, run the step, record its metrics and unload, also on failure.

    With `loaded` and a `model_key`, a model already loaded under that key is reused and the model
    stays loaded after a step that succeeds; the caller releases it.
    """
    key = step.model_key
    shared = loaded if loaded is not None and key is not None else None
    if loaded is not None and (key is None or loaded.key != key):
        # Before the reset: otherwise this step's peak counts the model of the step before it.
        loaded.release()
    reset_peak()
    started = time.monotonic()
    model = shared.get(key, step.model) if shared is not None and key is not None else step.model()
    status: Literal["done", "failed"] = "failed"
    try:
        step.run(job_dir, model)
        status = "done"
    finally:
        try:
            # Measured before unloading: an Ollama model's server process ends with the model.
            metrics = StepMetrics(status, round(time.monotonic() - started, 1), peak())
            record(job_dir, step.name, metrics)
        finally:
            if shared is None:
                model.unload()
            elif status == "failed":
                shared.release()
    return metrics


def record(job_dir: Path, name: str, metrics: StepMetrics) -> None:
    """Add a step to `metrics.json` atomically, keeping the cache fields the engine wrote."""
    annotate(job_dir, name, **asdict(metrics))


def annotate(job_dir: Path, name: str, **fields: object) -> None:
    """Set fields of a step in `metrics.json` atomically; a field set to None is removed."""
    data = read_metrics(job_dir)
    entry = {**data["steps"].get(name, {}), **fields}
    data["steps"][name] = {key: value for key, value in entry.items() if value is not None}
    write_atomic(job_dir / "metrics.json", json.dumps(data, indent=2) + "\n")


def read_metrics(job_dir: Path) -> dict[str, Any]:
    path = job_dir / "metrics.json"
    if not path.exists():
        return {"peak_limit_bytes": PEAK_LIMIT, "steps": {}}
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return data


# Peaks of model servers that a step started and stopped before it ended (`server_stopped`).
stopped_servers: list[int] = []


def server_stopped(pid: int) -> None:
    """Record a model server's peak just before it stops, so the step's peak still counts it."""
    stopped_servers.append(served_peak(pid))


def reset_peak() -> None:
    stopped_servers.clear()
    if sys.platform == "darwin":
        ctypes.CDLL("/usr/lib/libproc.dylib").proc_reset_footprint_interval(os.getpid())


def peak() -> int:
    """Peak memory in bytes since `reset_peak`, plus any model server process (Ollama, ComfyUI)."""
    if sys.platform != "darwin":
        # CI on Linux has no footprint counters: the lifetime peak resident size, in KiB.
        import resource

        return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024
    own = rusage(os.getpid())[33]  # ri_interval_max_phys_footprint
    # Like the benchmark: Ollama's model weights are file-mapped, so they show in the resident size
    # but not in the footprint.
    # A ComfyUI server is started by its step (LTX-Video), so its lifetime peak is the step's.
    served = sum(served_peak(pid) for pid in ollama_runner_pids() + comfyui_pids())
    # Servers run one after another, so the largest one counts, not their sum.
    return int(own + max([served, *stopped_servers]))


def served_peak(pid: int) -> int:
    """A model server's peak: its lifetime peak footprint, or its resident size if larger."""
    try:
        fields = rusage(pid)
    except OSError:
        # The process ended after `pgrep` listed it (macOS `pgrep` can even list itself).
        return 0
    return max(fields[28], fields[6])


def rusage(pid: int) -> list[int]:
    """Return the `rusage_info_v4` fields of a process (`proc_pid_rusage`, <sys/resource.h>)."""
    libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
    buffer = (ctypes.c_uint64 * 64)()  # rusage_info_v4 is 16 bytes of uuid + 37 uint64 fields
    if libproc.proc_pid_rusage(pid, 4, ctypes.byref(buffer)) != 0:
        raise OSError(f"proc_pid_rusage failed for pid {pid}")
    return [int(field) for field in buffer[2:]]  # skip ri_uuid


def ollama_runner_pids() -> list[int]:
    # Ollama 0.40 serves each loaded model from a `llama-server` child; older versions from
    # `ollama runner`.
    pattern = "ollama runner|lib/ollama/llama-server"
    result = subprocess.run(["pgrep", "-f", pattern], capture_output=True, text=True)
    return [int(pid) for pid in result.stdout.split()]


def comfyui_pids() -> list[int]:
    # Only the server `providers/local/comfyui.py` starts, never one the owner runs by hand.
    from reelforge.providers.local.comfyui import PORT

    result = subprocess.run(
        ["pgrep", "-f", f"main.py --listen 127.0.0.1 --port {PORT}"], capture_output=True, text=True
    )
    return [int(pid) for pid in result.stdout.split()]
