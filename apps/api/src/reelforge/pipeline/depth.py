"""Step `depth`: each scene's keyframe gets a depth map, `depth/scene-NN.png`."""

import os
from pathlib import Path

from reelforge.pipeline.script import Script
from reelforge.providers.depth import DepthProvider


def depth_path(job_dir: Path, number: int) -> Path:
    return job_dir / "depth" / f"scene-{number:02d}.png"


def write_depth(png: bytes, path: Path) -> None:
    """Write atomically: a temporary file, then a rename."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".png.tmp")
    temporary.write_bytes(png)
    os.replace(temporary, path)


def run(job_dir: Path, depth: DepthProvider) -> list[Path]:
    """Estimate every scene's depth, then unload the model, also on failure."""
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    paths = []
    try:
        for number in range(1, len(script.scenes) + 1):
            keyframe = job_dir / "keyframes" / f"scene-{number:02d}.png"
            path = depth_path(job_dir, number)
            write_depth(depth.estimate(keyframe.read_bytes()), path)
            paths.append(path)
    finally:
        depth.unload()
    return paths
