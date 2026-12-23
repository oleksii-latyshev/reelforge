from reelforge.modules.providers import CameraMove
from reelforge.modules.steps.domain.script import Scene, Script

KEYFRAME_WIDTH = 576
KEYFRAME_HEIGHT = 1024
PROMPT = "{character}. {scene}. {style}, vertical composition."
CHARACTER_PROMPT = (
    "{character}. The whole body from top to bottom in its natural pose, with the real anatomy of "
    "its kind, alone in the middle of the picture on a plain light background. {style}."
)
CAMERA_MOVES: tuple[CameraMove, ...] = ("push_in", "pan_right", "push_in", "pan_left")


def filled(template: str, **parts: str) -> str:
    return template.format(**{name: part.strip().rstrip(".") for name, part in parts.items()})


def image_prompt(script: Script, scene: Scene, style: str = "") -> str:
    return filled(
        PROMPT, character=script.character, scene=scene.image_prompt, style=style or script.style
    )


def character_prompt(script: Script, style: str = "") -> str:
    return filled(CHARACTER_PROMPT, character=script.character, style=style or script.style)


def camera_move(number: int) -> CameraMove:
    return CAMERA_MOVES[(number - 1) % len(CAMERA_MOVES)]
