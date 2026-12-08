"""Interface the `subtitles` step uses to time each spoken word."""

from pathlib import Path
from typing import Protocol

from pydantic import BaseModel, Field


class Word(BaseModel):
    """One spoken word and when it is heard, in seconds from the start of its scene's WAV."""

    text: str = Field(min_length=1)
    start: float = Field(ge=0)
    end: float = Field(ge=0)


class TranscribeProvider(Protocol):
    def transcribe(self, audio: Path) -> list[Word]:
        """Return the English words spoken in the WAV at `audio`. Loads the model on first use."""
        ...

    def unload(self) -> None:
        """Release the model from memory. Called once a step is finished, also on failure."""
        ...
