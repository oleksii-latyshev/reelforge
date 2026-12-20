"""Step 2, `keyframes`: every scene of the script becomes `scene-NN.png` in the node's folder.

A scene is drawn with its `seed` (42 unless it was regenerated): the same starting noise keeps the
character's look closer across scenes, and a rerun of the same script draws the same pictures
(docs/decisions.md).
"""

from pathlib import Path

from reelforge.pipeline.files import OnScene, no_progress, write_atomic
from reelforge.pipeline.script import Scene, Script, read_script
from reelforge.providers.image import ImageProvider, ImageRequest

# docs/decisions.md, Keyframe resolution: 9:16, upscaled to 1080×1920 when the clip is rendered.
WIDTH = 576
HEIGHT = 1024


# Character first, then what the scene shows, then the style shared by every keyframe. The web app
# previews a style with it (`GET /api/nodes`).
PROMPT = "{character}. {scene}. {style}, vertical composition."


def image_prompt(script: Script, scene: Scene, style: str = "") -> str:
    """The prompt of a scene's keyframe; `style` replaces the script's own unless it is empty."""
    parts = {
        "character": script.character,
        "scene": scene.image_prompt,
        "style": style or script.style,
    }
    return PROMPT.format(**{name: part.strip().rstrip(".") for name, part in parts.items()})


def keyframe_path(folder: Path, number: int) -> Path:
    return folder / f"scene-{number:02d}.png"


def run(
    script: Path,
    folder: Path,
    images: ImageProvider,
    on_scene: OnScene = no_progress,
    style: str = "",
) -> list[Path]:
    """Draw the keyframes that do not exist yet.

    Each keyframe is written as soon as it is drawn, so a rerun after a crash draws only the rest.
    """
    script_model = read_script(script)
    paths = [keyframe_path(folder, n) for n in range(1, len(script_model.scenes) + 1)]
    missing = [
        (path, ImageRequest(image_prompt(script_model, scene, style), scene.seed))
        for path, scene in zip(paths, script_model.scenes, strict=True)
        if not path.exists()
    ]
    if missing:
        drawn = images.draw([request for _, request in missing], WIDTH, HEIGHT)
        for (path, _), png in zip(missing, drawn, strict=True):
            write_atomic(path, png)
            on_scene()
    return paths
