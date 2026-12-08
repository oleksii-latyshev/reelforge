"""Interface the `depth` step uses to talk to a depth model."""

from typing import Protocol


class DepthProvider(Protocol):
    def estimate(self, image: bytes) -> bytes:
        """Return the depth map of a PNG image: a greyscale PNG of the same size, nearer is
        brighter, values stretched to 0–255."""
        ...

    def unload(self) -> None:
        """Release the model from memory. Called once a step is finished, also on failure."""
        ...
