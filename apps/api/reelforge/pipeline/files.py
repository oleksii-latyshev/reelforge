"""Atomic writes: every step output is written under a temporary name and renamed when complete.

A crash or kill therefore never leaves a half-written file under the output's own name, which
resume (`pipeline/job.py`) would take for finished.
"""

import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

# Called by a per-scene step after it has written a scene, so a run can show its progress.
OnScene = Callable[[], None]


def no_progress() -> None:
    """The `OnScene` of a step nobody follows."""


@contextmanager
def atomic_path(path: Path) -> Iterator[Path]:
    """Yield a temporary path next to `path` (`scene-01.tmp.png`), renamed to `path` on success.

    The temporary name keeps the extension, so tools that pick a format by it (ffmpeg) still can.
    On failure the temporary file is removed.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f"{path.stem}.tmp{path.suffix}")
    try:
        yield temporary
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def write_atomic(path: Path, data: bytes | str) -> Path:
    """Write bytes, or text as UTF-8, atomically."""
    with atomic_path(path) as temporary:
        temporary.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)
    return path
