"""Step 2, `keyframes`: every scene of `script/script.json` becomes `keyframes/scene-NN.png`.

A scene is drawn with its `seed` (42 unless it was regenerated): the same starting noise keeps the
character's look closer across scenes, and a rerun of the same script draws the same pictures
(docs/decisions.md).
"""

from pathlib import Path

from reelforge.pipeline.files import write_atomic
from reelforge.pipeline.script import Scene, Script
from reelforge.providers.image import ImageProvider, ImageRequest

# docs/decisions.md, Keyframe resolution: 9:16, upscaled to 1080×1920 when the clip is rendered.
WIDTH = 576
HEIGHT = 1024


def image_prompt(script: Script, scene: Scene) -> str:
    """Character first, then what the scene shows, then the style shared by every keyframe."""
    parts = [script.character, scene.image_prompt, script.style]
    return ". ".join(part.strip().rstrip(".") for part in parts) + ", vertical composition."


def keyframe_path(job_dir: Path, number: int) -> Path:
    return job_dir / "keyframes" / f"scene-{number:02d}.png"


def run(job_dir: Path, images: ImageProvider) -> list[Path]:
    """Draw the keyframes that do not exist yet.

    Each keyframe is written as soon as it is drawn, so a rerun after a crash draws only the rest.
    """
    script_path = job_dir / "script" / "script.json"
    script = Script.model_validate_json(script_path.read_text(encoding="utf-8"))
    paths = [keyframe_path(job_dir, n) for n in range(1, len(script.scenes) + 1)]
    missing = [
        (path, ImageRequest(image_prompt(script, scene), scene.seed))
        for path, scene in zip(paths, script.scenes, strict=True)
        if not path.exists()
    ]
    if missing:
        drawn = images.draw([request for _, request in missing], WIDTH, HEIGHT)
        for (path, _), png in zip(missing, drawn, strict=True):
            write_atomic(path, png)
    return paths
