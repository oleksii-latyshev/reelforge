from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

from reelforge.providers.image import ImageError, ImageRequest
from reelforge.providers.llm import LLMError
from reelforge.providers.motion import CameraMove
from reelforge.providers.transcribe import Word
from reelforge.providers.voice import Speech


class FakeLLM:
    def __init__(self, *answers: str) -> None:
        self.answers = list(answers)
        self.prompts: list[str] = []
        self.systems: list[str] = []

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        self.prompts.append(prompt)
        self.systems.append(system)
        return self.answers.pop(0)

    def unload(self) -> None:
        pass


class BrokenLLM(FakeLLM):
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        raise LLMError("Ollama is not running. Start it with `ollama serve`.")


class FakeImages:
    def __init__(self, fail_after: int | None = None) -> None:
        self.fail_after = fail_after
        self.calls: list[tuple[list[ImageRequest], int, int]] = []

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        self.calls.append((list(requests), width, height))
        for number, request in enumerate(requests):
            if number == self.fail_after:
                raise ImageError("out of memory")
            yield f"png:{request.prompt}".encode()

    def unload(self) -> None:
        pass


class FakeDepth:
    def __init__(self, fail_on: int | None = None) -> None:
        self.images: list[bytes] = []
        self.fail_on = fail_on

    def estimate(self, image: bytes) -> bytes:
        self.images.append(image)
        if len(self.images) == self.fail_on:
            raise RuntimeError("MPS out of memory")
        return b"depth of " + image

    def unload(self) -> None:
        pass


class FakeMotion:
    def __init__(self) -> None:
        self.calls: list[tuple[Path, Path, CameraMove, float, Path]] = []

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        self.calls.append((keyframe, depth, move, seconds, output))
        output.write_bytes(b"mp4")


SAMPLE_RATE = 24000


class FakeVoice:
    def __init__(self, fail_on: int | None = None) -> None:
        self.texts: list[str] = []
        self.fail_on = fail_on

    def speak(self, text: str) -> Speech:
        self.texts.append(text)
        if len(self.texts) == self.fail_on:
            raise RuntimeError("Kokoro failed")
        frames = len(text.split()) * SAMPLE_RATE // 10
        return Speech(pcm=b"\x00\x00" * frames, sample_rate=SAMPLE_RATE)

    def unload(self) -> None:
        pass


class FakeTranscriber:
    def __init__(self, fail: bool = False) -> None:
        self.audio: list[Path] = []
        self.fail = fail

    def transcribe(self, audio: Path) -> list[Word]:
        self.audio.append(audio)
        if self.fail:
            raise RuntimeError("Whisper failed")
        return [Word(text=audio.stem, start=0.0, end=0.5)]

    def unload(self) -> None:
        pass


class FakeModel:
    def __init__(self, events: list[str]) -> None:
        self.events = events
        events.append("load")

    def unload(self) -> None:
        self.events.append("unload")
