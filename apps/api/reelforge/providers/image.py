"""Interface the `keyframes` step uses to talk to an image model."""

from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from typing import Protocol


class ImageError(Exception):
    """The model could not be called at all (not installed, weights missing, out of memory)."""


@dataclass(frozen=True)
class ImageRequest:
    prompt: str
    seed: int


class ImageProvider(Protocol):
    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        """Yield one PNG per request, in order, as soon as each is drawn.

        All prompts come at once so a local model can encode them first and then free its text
        encoders before drawing.
        """
        ...

    def unload(self) -> None:
        """Release the model from memory. Called once a step is finished, also on failure."""
        ...
