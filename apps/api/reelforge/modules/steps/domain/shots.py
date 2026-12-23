from collections.abc import Sequence
from itertools import pairwise
from typing import Literal, get_args

from reelforge.modules.steps.domain.problems import RepeatedShotError, TooFewShotsError

Shot = Literal[
    "extreme wide shot",
    "wide shot",
    "low angle shot",
    "overhead shot",
    "side view",
    "close-up",
]
SHOTS: tuple[Shot, ...] = get_args(Shot)
MIN_SHOTS = 4


def check_shots(shots: Sequence[Shot]) -> None:
    repeated = [n for n, (before, shot) in enumerate(pairwise(shots), start=2) if before == shot]
    if repeated:
        raise RepeatedShotError(repeated)
    different = len(set(shots))
    if different < MIN_SHOTS:
        raise TooFewShotsError(different, MIN_SHOTS)


def without_shot(image_prompt: str) -> str:
    text = image_prompt.strip()
    for shot in SHOTS:
        prefix = f"{shot}: "
        if text.lower().startswith(prefix):
            return text[len(prefix) :]
    return text


def directed(shot: Shot, image_prompt: str) -> str:
    return f"{shot.capitalize()}: {without_shot(image_prompt)}"
