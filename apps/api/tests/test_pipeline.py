"""The whole pipeline with fake models and real ffmpeg: `reelforge run` without the Mac."""

import io
import json
import shutil
import subprocess
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

from reelforge.cli import Providers, motion_step, run_pipeline
from reelforge.pipeline.manager import NoModel
from reelforge.providers.image import ImageRequest
from reelforge.providers.motion import CameraMove
from reelforge.providers.transcribe import Word
from reelforge.providers.voice import Speech

NARRATION = (
    "Octopuses have three hearts because two of them pump blood through the gills "
    "and one feeds the body."
)
SCENES = 6
SPEECH_SECONDS = 0.5

pytestmark = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg is not installed",
)


class Models:
    """Records which fake models are loaded, to check that two never are at once."""

    def __init__(self) -> None:
        self.loaded: set[str] = set()
        self.most_at_once = 0

    def load(self, name: str) -> None:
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
        scene = {"narration": NARRATION, "image_prompt": "a coral reef"}
        return json.dumps(
            {"character": "an orange octopus", "style": "flat", "scenes": [scene] * SCENES}
        )

    def unload(self) -> None:
        self.models.unload("llm")


class FakeImages:
    def __init__(self, models: Models) -> None:
        self.models = models

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        self.models.load("images")
        for _ in requests:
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
    def __init__(self, models: Models) -> None:
        self.models = models

    def speak(self, text: str) -> Speech:
        self.models.load("voice")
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
    """A small coloured clip instead of a parallax render; `assemble` scales it up."""

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        source = f"color=c=teal:s=108x192:r=30:d={seconds}"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", source, "-f", "mp4", output],
            check=True,
        )


def probe(path: Path) -> dict[str, Any]:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-of", "json",
         "-show_entries", "stream=codec_type,width,height:format=duration", str(path)],
        capture_output=True, text=True, check=True,
    )  # fmt: skip
    info: dict[str, Any] = json.loads(result.stdout)
    return info


def test_run_pipeline_makes_a_vertical_video_with_sound(tmp_path: Path) -> None:
    models = Models()
    providers = Providers(
        llm=lambda: FakeLLM(models),
        images=lambda: FakeImages(models),
        depth=lambda: FakeDepth(models),
        voice=lambda: FakeVoice(models),
        transcriber=lambda: FakeTranscriber(models),
        motion=FakeMotion,
    )
    progress: list[str] = []

    final = run_pipeline("Why octopuses have three hearts", tmp_path, providers, progress.append)

    assert final == tmp_path / "assemble" / "final.mp4"
    info = probe(final)
    streams = {stream["codec_type"]: stream for stream in info["streams"]}
    assert (streams["video"]["width"], streams["video"]["height"]) == (1080, 1920)
    assert "audio" in streams
    assert float(info["format"]["duration"]) == pytest.approx(SCENES * SPEECH_SECONDS, abs=0.1)
    assert models.most_at_once == 1
    assert models.loaded == set()
    started = [line for line in progress if "done" not in line]
    assert started == [
        "[1/7] script", "[2/7] keyframes", "[3/7] depth", "[4/7] voice",
        "[5/7] subtitles", "[6/7] motion", "[7/7] assemble",
    ]  # fmt: skip
    assert not list((tmp_path / "assemble").glob("*tmp*"))
    metrics = json.loads((tmp_path / "metrics.json").read_text())
    assert list(metrics["steps"]) == [
        "script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble",
    ]  # fmt: skip
    assert all(step["status"] == "done" for step in metrics["steps"].values())


def test_motion_step_loads_the_video_model_only_when_video_is_enabled() -> None:
    def fail() -> Any:
        raise AssertionError("not called")

    class FakeVideo(FakeMotion):
        def unload(self) -> None:
            pass

    assert motion_step(Providers(fail, fail, fail, fail, fail, FakeMotion)).model is NoModel
    video = Providers(fail, fail, fail, fail, fail, FakeMotion, video=FakeVideo)
    assert motion_step(video).model is FakeVideo
