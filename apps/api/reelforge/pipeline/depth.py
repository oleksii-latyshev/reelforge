"""Step `depth`: each scene's keyframe gets a depth map, `scene-NN.png` in the node's folder."""

from pathlib import Path

from reelforge.pipeline.files import OnScene, no_progress, write_atomic
from reelforge.pipeline.keyframes import keyframe_path
from reelforge.pipeline.script import read_script
from reelforge.providers.depth import DepthProvider


def depth_path(folder: Path, number: int) -> Path:
    return folder / f"scene-{number:02d}.png"


def run(
    script: Path,
    keyframes: Path,
    folder: Path,
    depth: DepthProvider,
    on_scene: OnScene = no_progress,
) -> list[Path]:
    """Estimate the depth of every scene that has no map yet."""
    script_model = read_script(script)
    paths = []
    for number in range(1, len(script_model.scenes) + 1):
        keyframe = keyframe_path(keyframes, number)
        path = depth_path(folder, number)
        if not path.exists():
            write_atomic(path, depth.estimate(keyframe.read_bytes()))
            on_scene()
        paths.append(path)
    return paths
