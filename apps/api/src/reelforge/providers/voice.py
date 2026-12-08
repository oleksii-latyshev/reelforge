"""Interface the `voice` step uses to turn narration into speech."""

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Speech:
    """Mono audio as 16-bit signed little-endian PCM samples."""

    pcm: bytes
    sample_rate: int


class VoiceProvider(Protocol):
    def speak(self, text: str) -> Speech:
        """Return `text` spoken in English. Loads the model on first use."""
        ...

    def unload(self) -> None:
        """Release the model from memory. Called once a step is finished, also on failure."""
        ...
