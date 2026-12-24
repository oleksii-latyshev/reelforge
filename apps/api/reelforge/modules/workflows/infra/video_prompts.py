from pathlib import Path

from reelforge.modules.steps import Script

ONE_CALM_ACTION = (
    "The character stays where it is and makes one small, slow movement: it gently sways and "
    "blinks once. The camera is still. The character keeps exactly the same shape, face and "
    "colours."
)


def scene_prompts(job_dir: Path) -> dict[str, str]:
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    return {
        f"scene-{number:02d}": f"{script.style}. {script.character}. {ONE_CALM_ACTION}"
        for number, scene in enumerate(script.scenes, start=1)
        if scene.motion == "video"
    }
