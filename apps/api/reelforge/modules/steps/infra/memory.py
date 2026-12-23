import ctypes
import os
import resource
import subprocess
import sys

from reelforge.core.process import child_peak, reset_child_peak
from reelforge.modules.providers import COMFYUI_PORT
from reelforge.modules.steps.errors import RusageFailedError

stopped_servers: list[int] = []

FOOTPRINT_FIELD = 33
LIFETIME_FOOTPRINT_FIELD = 28
RESIDENT_FIELD = 6
LIBPROC = "/usr/lib/libproc.dylib"
RUSAGE_INFO_V4 = 4


def server_stopped(pid: int) -> None:
    stopped_servers.append(served_peak(pid))


def reset_peak() -> None:
    stopped_servers.clear()
    reset_child_peak()
    if sys.platform == "darwin":
        ctypes.CDLL(LIBPROC).proc_reset_footprint_interval(os.getpid())


def peak() -> int:
    if sys.platform != "darwin":
        return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024 + child_peak()
    own = rusage(os.getpid())[FOOTPRINT_FIELD]
    served = sum(served_peak(pid) for pid in ollama_runner_pids() + comfyui_pids())
    return int(own + max([served, *stopped_servers]) + child_peak())


def served_peak(pid: int) -> int:
    try:
        fields = rusage(pid)
    except OSError:
        return 0
    return max(fields[LIFETIME_FOOTPRINT_FIELD], fields[RESIDENT_FIELD])


def rusage(pid: int) -> list[int]:
    libproc = ctypes.CDLL(LIBPROC)
    buffer = (ctypes.c_uint64 * 64)()
    if libproc.proc_pid_rusage(pid, RUSAGE_INFO_V4, ctypes.byref(buffer)) != 0:
        raise RusageFailedError(pid)
    return [int(field) for field in buffer[2:]]


def pids_matching(pattern: str) -> list[int]:
    result = subprocess.run(  # noqa: S603
        ["pgrep", "-f", pattern],  # noqa: S607
        capture_output=True,
        text=True,
        check=False,
    )
    return [int(pid) for pid in result.stdout.split()]


def ollama_runner_pids() -> list[int]:
    return pids_matching("ollama runner|lib/ollama/llama-server")


def comfyui_pids() -> list[int]:
    return pids_matching(f"main.py --listen 127.0.0.1 --port {COMFYUI_PORT}")
