from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any, Protocol

from reelforge.modules.providers.domain.media import ClipRequest, ImageRequest, Speech, Word


class LLMProvider(Protocol):
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str: ...

    def chance_of_yes(self, system: str, question: str) -> float: ...

    def unload(self) -> None: ...


class VisionProvider(Protocol):
    def chance_of_yes(self, question: str, images: Sequence[bytes]) -> float: ...

    def unload(self) -> None: ...


class ImageProvider(Protocol):
    def draw(
        self, requests: Sequence[ImageRequest], width: int, height: int
    ) -> Iterator[bytes]: ...

    def unload(self) -> None: ...


class VoiceProvider(Protocol):
    def speak(self, text: str) -> Speech: ...

    def unload(self) -> None: ...


class TranscribeProvider(Protocol):
    def transcribe(self, audio: Path) -> list[Word]: ...

    def unload(self) -> None: ...


class DepthProvider(Protocol):
    def estimate(self, image: bytes) -> bytes: ...

    def unload(self) -> None: ...


class MotionProvider(Protocol):
    def render(self, clip: ClipRequest) -> None: ...
