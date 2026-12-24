import io
import json
import subprocess
from collections import Counter
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

from PIL import Image

from reelforge.modules.providers import ClipRequest, ImageRequest, Speech, Word
from reelforge.modules.steps.domain.checks import BEST_SCORE
from reelforge.modules.workflows import Providers
from tests.modules.steps.builders import draft_scenes
from tests.modules.steps.fakes import chance

NARRATION = (
    "Octopuses have three hearts because two of them pump blood through the gills "
    "and one feeds the body."
)
SCENES = 6
TOPIC = "Why octopuses have three hearts"
SPEECH_SECONDS = 0.5


class Models:
    def __init__(self) -> None:
        self.loaded: set[str] = set()
        self.most_at_once = 0
        self.calls: Counter[str] = Counter()

    def load(self, name: str) -> None:
        self.calls[name] += 1
        self.loaded.add(name)
        self.most_at_once = max(self.most_at_once, len(self.loaded))

    def unload(self, name: str) -> None:
        self.loaded.discard(name)


def png(colour: str | int, mode: str = "RGB") -> bytes:
    out = io.BytesIO()
    Image.new(mode, (36, 64), colour).save(out, format="PNG")
    return out.getvalue()


class FakeLLM:
    def __init__(self, models: Models) -> None:
        self.models = models

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        self.models.load("llm")
        if "notes" in schema["properties"]:
            return json.dumps({"notes": "Scene 2 needs a fact."})
        scenes = draft_scenes(NARRATION, "a coral reef", SCENES)
        return json.dumps({"character": "an orange octopus", "style": "flat", "scenes": scenes})

    def chance_of_yes(self, _system: str, question: str) -> float:
        self.models.load("llm")
        return chance(question, "scene 2 " in question)

    def unload(self) -> None:
        self.models.unload("llm")


class FakeImages:
    def __init__(self, models: Models) -> None:
        self.models = models

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        self.models.load("images")
        for _ in requests:
            self.models.calls["image"] += 1
            yield png("teal")

    def unload(self) -> None:
        self.models.unload("images")


class FakeDepth:
    def __init__(self, models: Models) -> None:
        self.models = models

    def estimate(self, image: bytes) -> bytes:
        self.models.load("depth")
        return png(128, mode="L")

    def unload(self) -> None:
        self.models.unload("depth")


class FakeVoice:
    def __init__(self, models: Models, kill_at: int | None = None) -> None:
        self.models = models
        self.kill_at = kill_at

    def speak(self, text: str) -> Speech:
        self.models.load("voice")
        if self.models.calls["voice"] == self.kill_at:
            raise KeyboardInterrupt
        return Speech(pcm=b"\0\0" * round(24000 * SPEECH_SECONDS), sample_rate=24000)

    def unload(self) -> None:
        self.models.unload("voice")


class FakeTranscriber:
    def __init__(self, models: Models) -> None:
        self.models = models

    def transcribe(self, audio: Path) -> list[Word]:
        self.models.load("transcriber")
        return [Word(text="Three", start=0.0, end=0.2), Word(text="hearts.", start=0.2, end=0.4)]

    def unload(self) -> None:
        self.models.unload("transcriber")


class FakeMotion:
    def __init__(self, models: Models) -> None:
        self.models = models

    def render(self, clip: ClipRequest) -> None:
        self.models.calls["motion"] += 1
        source = f"color=c=teal:s=108x192:r=30:d={clip.seconds}"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", source, "-f", "mp4", clip.output],
            check=True,
        )


def probe(path: Path) -> dict[str, Any]:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-of",
            "json",
            "-show_entries",
            "stream=codec_type,width,height:format=duration",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    info: dict[str, Any] = json.loads(result.stdout)
    return info


def fakes(models: Models, kill_voice_at: int | None = None) -> Providers:
    return {
        "ollama": lambda: FakeLLM(models),
        "flux2-klein": lambda: FakeImages(models),
        "mflux": lambda: FakeImages(models),
        "depth-anything": lambda: FakeDepth(models),
        "kokoro": lambda: FakeVoice(models, kill_voice_at),
        "whisper": lambda: FakeTranscriber(models),
        "parallax": lambda: FakeMotion(models),
    }


class Writer:
    def __init__(self, scores: list[int], fail_at_critic: int | None = None) -> None:
        self.scores = list(scores)
        self.fail_at_critic = fail_at_critic
        self.drafts = 0
        self.critiques = 0
        self.faults_left = 0
        self.judging = False
        self.created = 0
        self.prompts: list[str] = []
        self.systems: list[str] = []

    def make(self) -> "Writer":
        self.created += 1
        return self

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        if "notes" in schema["properties"]:
            self.judging = False
            return json.dumps({"notes": f"Notes {self.scores.pop(0)}."})
        self.drafts += 1
        self.prompts.append(prompt)
        self.systems.append(system)
        scenes = draft_scenes(NARRATION, "a coral reef", SCENES)
        character = f"an orange octopus, draft {self.drafts}"
        return json.dumps({"character": character, "style": "flat", "scenes": scenes})

    def chance_of_yes(self, _system: str, question: str) -> float:
        if not self.judging:
            self.judging = True
            self.critiques += 1
            if self.critiques == self.fail_at_critic:
                raise KeyboardInterrupt
            self.faults_left = BEST_SCORE - self.scores[0]
        faulty = self.faults_left > 0
        self.faults_left -= 1
        return chance(question, faulty)

    def unload(self) -> None:
        pass


def ignore_finished(job_id: str, job_dir: Path) -> None:
    return
