"""Step 2, `keyframes`: every scene of `script/script.json` becomes `keyframes/scene-NN.png`."""

import os
from pathlib import Path

from reelforge.pipeline.script import Scene, Script
from reelforge.providers.image import ImageProvider, ImageRequest

# docs/decisions.md, Keyframe resolution: 9:16, upscaled to 1080×1920 when the clip is rendered.
WIDTH = 576
HEIGHT = 1024
# Every scene is drawn with the same seed: the same starting noise keeps the character's look closer
# across scenes, and a rerun of the same script draws the same pictures (docs/decisions.md).
SEED = 42


def image_prompt(script: Script, scene: Scene) -> str:
    """Character first, then what the scene shows, then the style shared by every keyframe."""
    parts = [script.character, scene.image_prompt, script.style]
    return ". ".join(part.strip().rstrip(".") for part in parts) + ", vertical composition."


def keyframe_path(job_dir: Path, number: int) -> Path:
    return job_dir / "keyframes" / f"scene-{number:02d}.png"


def write_keyframe(png: bytes, path: Path) -> None:
    """Write a keyframe atomically: a temporary file, then a rename."""
    temporary = path.with_suffix(".png.tmp")
    temporary.write_bytes(png)
    os.replace(temporary, path)


def run(job_dir: Path, images: ImageProvider) -> list[Path]:
    """Draw the keyframes that do not exist yet.

    Each keyframe is written as soon as it is drawn, so a rerun after a crash draws only the rest.
    """
    script_path = job_dir / "script" / "script.json"
    script = Script.model_validate_json(script_path.read_text(encoding="utf-8"))
    paths = [keyframe_path(job_dir, n) for n in range(1, len(script.scenes) + 1)]
    missing = [
        (path, ImageRequest(image_prompt(script, scene), SEED))
        for path, scene in zip(paths, script.scenes, strict=True)
        if not path.exists()
    ]
    if missing:
        paths[0].parent.mkdir(parents=True, exist_ok=True)
        drawn = images.draw([request for _, request in missing], WIDTH, HEIGHT)
        for (path, _), png in zip(missing, drawn, strict=True):
            write_keyframe(png, path)
    return paths
