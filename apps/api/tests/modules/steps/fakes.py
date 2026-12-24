from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

from reelforge.modules.providers import (
    CameraMove,
    ClipRequest,
    ImageError,
    ImageRequest,
    LLMError,
    Speech,
    Word,
)

FAULT_QUESTIONS = ("factually wrong", "only repeat")


def chance(question: str, faulty: bool) -> float:
    asks_for_a_fault = any(words in question for words in FAULT_QUESTIONS)
    return 1.0 if faulty == asks_for_a_fault else 0.0


class FakeLLM:
    def __init__(self, *answers: str, faults: tuple[str, ...] = ()) -> None:
        self.answers = list(answers)
        self.faults = faults
        self.questions: list[str] = []
        self.prompts: list[str] = []
        self.systems: list[str] = []

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        self.prompts.append(prompt)
        self.systems.append(system)
        return self.answers.pop(0)

    def chance_of_yes(self, system: str, question: str) -> float:
        self.questions.append(question)
        return chance(question, any(words in question for words in self.faults))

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

    def render(self, clip: ClipRequest) -> None:
        self.calls.append((clip.keyframe, clip.depth, clip.move, clip.seconds, clip.output))
        clip.output.write_bytes(b"mp4")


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


class FakeVision:
    def __init__(self, faults: set[tuple[bytes, str]] | None = None) -> None:
        self.faults = faults or set()
        self.questions: list[tuple[str, list[bytes]]] = []

    def chance_of_yes(self, question: str, images: Sequence[bytes]) -> float:
        self.questions.append((question, list(images)))
        wrong = any(frame == images[0] and words in question for frame, words in self.faults)
        asks_for_a_fault = "anatomy" in question
        return 0.9 if wrong == asks_for_a_fault else 0.1

    def unload(self) -> None:
        pass
