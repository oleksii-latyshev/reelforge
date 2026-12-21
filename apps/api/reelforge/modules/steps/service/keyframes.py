from pathlib import Path

from reelforge.modules.providers import ImageRequest
from reelforge.modules.steps.domain.layout import keyframe_path
from reelforge.modules.steps.domain.rendering import KEYFRAME_HEIGHT, KEYFRAME_WIDTH, image_prompt
from reelforge.modules.steps.domain.requests import KeyframesRequest
from reelforge.modules.steps.infra.documents import read_script
from reelforge.modules.steps.infra.files import write_atomic


def run_keyframes(request: KeyframesRequest) -> list[Path]:
    script_model = read_script(request.script)
    paths = [keyframe_path(request.folder, n) for n in range(1, len(script_model.scenes) + 1)]
    missing = [
        (path, ImageRequest(image_prompt(script_model, scene, request.style), scene.seed))
        for path, scene in zip(paths, script_model.scenes, strict=True)
        if not path.exists()
    ]
    if missing:
        drawn = request.images.draw(
            [image for _, image in missing], KEYFRAME_WIDTH, KEYFRAME_HEIGHT
        )
        for (path, _), png in zip(missing, drawn, strict=True):
            write_atomic(path, png)
            request.on_scene()
    return paths
