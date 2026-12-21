from pathlib import Path

from reelforge.modules.providers import motion_prompt
from reelforge.modules.steps import Script, camera_move


def scene_prompts(job_dir: Path) -> dict[str, str]:
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    return {
        f"scene-{number:02d}": (
            f"{scene.image_prompt}. {script.style}. {script.character} keeps the same look and "
            f"shape throughout. {motion_prompt(camera_move(number))}"
        )
        for number, scene in enumerate(script.scenes, start=1)
        if scene.motion == "video"
    }
