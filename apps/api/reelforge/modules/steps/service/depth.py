from pathlib import Path

from reelforge.modules.steps.domain.layout import depth_path, keyframe_path
from reelforge.modules.steps.domain.requests import DepthRequest
from reelforge.modules.steps.infra.documents import read_script
from reelforge.modules.steps.infra.files import write_atomic


def run_depth(request: DepthRequest) -> list[Path]:
    script_model = read_script(request.script)
    paths = []
    for number in range(1, len(script_model.scenes) + 1):
        keyframe = keyframe_path(request.keyframes, number)
        path = depth_path(request.folder, number)
        if not path.exists():
            write_atomic(path, request.depth.estimate(keyframe.read_bytes()))
            request.on_scene()
        paths.append(path)
    return paths
