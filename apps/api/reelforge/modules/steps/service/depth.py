from pathlib import Path

from reelforge.modules.steps.domain.layout import depth_path, keyframe_path
from reelforge.modules.steps.domain.progress import OnScene, no_progress
from reelforge.modules.steps.infra.documents import read_script
from reelforge.modules.steps.infra.files import write_atomic
from reelforge.providers.depth import DepthProvider


def run_depth(  # noqa: PLR0913, PLR0917
    script: Path,
    keyframes: Path,
    folder: Path,
    depth: DepthProvider,
    on_scene: OnScene = no_progress,
) -> list[Path]:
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
