from pathlib import Path

from reelforge.modules.providers import ImageProvider, ImageRequest
from reelforge.modules.steps.domain.layout import CHARACTER_FILES, character_path, keyframe_path
from reelforge.modules.steps.domain.rendering import (
    KEYFRAME_HEIGHT,
    KEYFRAME_WIDTH,
    character_prompt,
    image_prompt,
)
from reelforge.modules.steps.domain.requests import KeyframesRequest
from reelforge.modules.steps.domain.script import DEFAULT_SEED
from reelforge.modules.steps.domain.seeds import drawing_seed
from reelforge.modules.steps.infra.documents import read_script
from reelforge.modules.steps.infra.files import write_atomic


def draw_character(images: ImageProvider, folder: Path, prompt: str, seed: int) -> Path:
    path = character_path(folder, prompt)
    if path.exists():
        return path
    [png] = images.draw([ImageRequest(prompt, seed)], KEYFRAME_WIDTH, KEYFRAME_HEIGHT)
    for outdated in folder.glob(CHARACTER_FILES):
        outdated.unlink()
    return write_atomic(path, png)


def run_keyframes(request: KeyframesRequest) -> list[Path]:
    script = read_script(request.script)
    paths = [keyframe_path(request.folder, n) for n in range(1, len(script.scenes) + 1)]
    missing = [
        (path, scene, request.seeds.get(number, drawing_seed(scene.seed, request.take)))
        for number, (path, scene) in enumerate(zip(paths, script.scenes, strict=True), start=1)
        if not path.exists()
    ]
    if not missing:
        return paths
    reference = (
        draw_character(
            request.images,
            request.folder,
            character_prompt(script, request.style),
            drawing_seed(DEFAULT_SEED, request.take),
        )
        if request.draw_character_first
        else None
    )
    drawn = request.images.draw(
        [
            ImageRequest(image_prompt(script, scene, request.style), seed, reference)
            for _, scene, seed in missing
        ],
        KEYFRAME_WIDTH,
        KEYFRAME_HEIGHT,
    )
    for (path, _, _), png in zip(missing, drawn, strict=True):
        write_atomic(path, png)
        request.on_scene()
    return paths
