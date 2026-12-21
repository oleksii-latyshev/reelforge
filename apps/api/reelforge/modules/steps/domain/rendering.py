from reelforge.modules.providers import CameraMove
from reelforge.modules.steps.domain.script import Scene, Script

KEYFRAME_WIDTH = 576
KEYFRAME_HEIGHT = 1024
PROMPT = "{character}. {scene}. {style}, vertical composition."
CAMERA_MOVES: tuple[CameraMove, ...] = ("push_in", "pan_right", "push_in", "pan_left")


def image_prompt(script: Script, scene: Scene, style: str = "") -> str:
    parts = {
        "character": script.character,
        "scene": scene.image_prompt,
        "style": style or script.style,
    }
    return PROMPT.format(**{name: part.strip().rstrip(".") for name, part in parts.items()})


def camera_move(number: int) -> CameraMove:
    return CAMERA_MOVES[(number - 1) % len(CAMERA_MOVES)]
