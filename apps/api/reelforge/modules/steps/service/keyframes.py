from pathlib import Path

from reelforge.modules.steps.domain.layout import keyframe_path
from reelforge.modules.steps.domain.progress import OnScene, no_progress
from reelforge.modules.steps.domain.rendering import KEYFRAME_HEIGHT, KEYFRAME_WIDTH, image_prompt
from reelforge.modules.steps.infra.documents import read_script
from reelforge.modules.steps.infra.files import write_atomic
from reelforge.providers.image import ImageProvider, ImageRequest


def run_keyframes(  # noqa: PLR0913, PLR0917
    script: Path,
    folder: Path,
    images: ImageProvider,
    on_scene: OnScene = no_progress,
    style: str = "",
) -> list[Path]:
    script_model = read_script(script)
    paths = [keyframe_path(folder, n) for n in range(1, len(script_model.scenes) + 1)]
    missing = [
        (path, ImageRequest(image_prompt(script_model, scene, style), scene.seed))
        for path, scene in zip(paths, script_model.scenes, strict=True)
        if not path.exists()
    ]
    if missing:
        drawn = images.draw([request for _, request in missing], KEYFRAME_WIDTH, KEYFRAME_HEIGHT)
        for (path, _), png in zip(missing, drawn, strict=True):
            write_atomic(path, png)
            on_scene()
    return paths
