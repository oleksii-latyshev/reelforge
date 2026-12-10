"""Step `depth`: each scene's keyframe gets a depth map, `depth/scene-NN.png`."""

from pathlib import Path

from reelforge.pipeline.files import write_atomic
from reelforge.pipeline.script import Script
from reelforge.providers.depth import DepthProvider


def depth_path(job_dir: Path, number: int) -> Path:
    return job_dir / "depth" / f"scene-{number:02d}.png"


def run(job_dir: Path, depth: DepthProvider) -> list[Path]:
    """Estimate the depth of every scene that has no map yet."""
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    paths = []
    for number in range(1, len(script.scenes) + 1):
        keyframe = job_dir / "keyframes" / f"scene-{number:02d}.png"
        path = depth_path(job_dir, number)
        if not path.exists():
            write_atomic(path, depth.estimate(keyframe.read_bytes()))
        paths.append(path)
    return paths
