"""Interface the `motion` step uses to turn a keyframe into a clip."""

from pathlib import Path
from typing import Literal, Protocol

CameraMove = Literal["push_in", "pan_left", "pan_right"]


class MotionError(Exception):
    """A clip could not be rendered; the message says why and is shown to the user."""


class MotionProvider(Protocol):
    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        """Write an MP4 clip of `seconds` to `output`, moving the camera through the keyframe."""
        ...


class VideoProvider(MotionProvider, Protocol):
    """A `MotionProvider` backed by a video model; the model manager unloads it after the step."""

    def unload(self) -> None:
        """Release the model from memory; a no-op when nothing is loaded."""
        ...
