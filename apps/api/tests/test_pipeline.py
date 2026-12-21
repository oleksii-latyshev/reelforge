"""The whole pipeline with fake models and real ffmpeg: `reelforge run` without the Mac."""

import io
import json
import shutil
import subprocess
from collections import Counter
from collections.abc import Callable, Iterator, Sequence
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

from reelforge.cli import job_workflow_for, main
from reelforge.pipeline.job import JobError, regenerate_scene
from reelforge.pipeline.script import read_script, write_script
from reelforge.providers.image import ImageRequest
from reelforge.providers.motion import CameraMove
from reelforge.providers.transcribe import Word
from reelforge.providers.voice import Speech
from reelforge.workflow.engine import Providers, run_workflow
from reelforge.workflow.model import model_of, template, with_params

NARRATION = (
    "Octopuses have three hearts because two of them pump blood through the gills "
    "and one feeds the body."
)
SCENES = 6
TOPIC = "Why octopuses have three hearts"
SPEECH_SECONDS = 0.5

pytestmark = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg is not installed",
)


class Models:
    """Records which fake models are loaded (two never may be at once) and every model call."""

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
        if "score" in schema["properties"]:  # the critic
            return json.dumps({"score": 7, "weakest_scene": 2, "notes": "Scene 2 needs a fact."})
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
            raise KeyboardInterrupt  # what Ctrl-C raises; a SIGKILL leaves only a stale .tmp file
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

    def __init__(self, models: Models) -> None:
        self.models = models

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        self.models.calls["motion"] += 1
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


def fakes(models: Models, kill_voice_at: int | None = None) -> Providers:
    """Fake providers by id, for the local providers of the `explainer-reel` template."""
    return {
        "ollama": lambda: FakeLLM(models),
        "mflux": lambda: FakeImages(models),
        "depth-anything": lambda: FakeDepth(models),
        "kokoro": lambda: FakeVoice(models, kill_voice_at),
        "whisper": lambda: FakeTranscriber(models),
        "parallax": lambda: FakeMotion(models),
    }


def run_pipeline(
    topic: str, job_dir: Path, providers: Providers, report: Callable[[str], None] = print
) -> Path:
    """`reelforge run "<topic>"` with fake providers: the template with its topic set."""
    final = run_workflow(job_workflow_for(topic), job_dir, providers, report)
    assert final is not None
    return final


def test_run_pipeline_makes_a_vertical_video_with_sound(tmp_path: Path) -> None:
    models = Models()
    progress: list[str] = []

    final = run_pipeline(TOPIC, tmp_path, fakes(models), progress.append)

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
        "[1/8] topic", "[2/8] script", "[3/8] keyframes", "[4/8] depth", "[5/8] voice",
        "[6/8] subtitles", "[7/8] motion", "[8/8] assemble",
    ]  # fmt: skip
    assert not list((tmp_path / "assemble").glob("*tmp*"))
    metrics = json.loads((tmp_path / "metrics.json").read_text())
    assert list(metrics["steps"]) == [
        "topic", "script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble",
    ]  # fmt: skip
    assert all(step["status"] == "done" for step in metrics["steps"].values())


def outputs(job_dir: Path) -> dict[str, bytes]:
    return {
        path.relative_to(job_dir).as_posix(): path.read_bytes()
        for path in sorted(job_dir.rglob("*"))
        if path.is_file() and path.name != "metrics.json"
    }


def test_a_job_killed_mid_step_resumes_from_that_step(tmp_path: Path) -> None:
    killed = Models()
    with pytest.raises(KeyboardInterrupt):
        run_pipeline(TOPIC, tmp_path, fakes(killed, kill_voice_at=3))

    voice = sorted(path.name for path in (tmp_path / "voice").iterdir())
    assert voice == ["scene-01.wav", "scene-02.wav"]
    assert not list(tmp_path.rglob("*tmp*"))
    steps = json.loads((tmp_path / "metrics.json").read_text())["steps"]
    assert {name: step["status"] for name, step in steps.items()} == {
        "topic": "done", "script": "done", "keyframes": "done", "depth": "done",
        "voice": "failed",
    }  # fmt: skip
    assert killed.loaded == set()

    resumed = Models()
    progress: list[str] = []
    final = run_pipeline(TOPIC, tmp_path, fakes(resumed), progress.append)

    assert final.exists()
    assert progress[:4] == [
        "[1/8] topic already done", "[2/8] script already done",
        "[3/8] keyframes already done", "[4/8] depth already done",
    ]  # fmt: skip
    # Finished steps load nothing; the voice step speaks only the scenes it had not finished.
    assert set(resumed.calls) == {"voice", "transcriber", "motion"}
    assert resumed.calls["voice"] == SCENES - 2


def test_a_finished_job_reruns_nothing(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    before = outputs(tmp_path)

    models = Models()
    run_pipeline(TOPIC, tmp_path, fakes(models))

    assert models.calls == Counter()
    assert outputs(tmp_path) == before


def test_regenerating_a_scene_redoes_only_that_scene_and_the_video(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    before = outputs(tmp_path)

    deleted = regenerate_scene(tmp_path, 3)

    assert sorted(p.relative_to(tmp_path).as_posix() for p in deleted) == [
        "assemble/final.mp4", "depth/scene-03.png", "keyframes/scene-03.png",
        "motion/scene-03.mp4", "subtitles/scene-03.json", "voice/scene-03.wav",
    ]  # fmt: skip
    models = Models()
    run_pipeline(TOPIC, tmp_path, fakes(models))

    assert models.calls == Counter(image=1, images=1, depth=1, voice=1, transcriber=1, motion=1)
    after = outputs(tmp_path)
    assert after.keys() == before.keys()
    # script.json changes: the scene's seed went up by one.
    untouched = [
        name
        for name in before
        if "scene-03" not in name and "final" not in name and "script" not in name
    ]
    assert all(after[name] == before[name] for name in untouched)
    assert [scene.seed for scene in read_script(tmp_path / "script").scenes] == [
        42,
        42,
        43,
        42,
        42,
        42,
    ]


def seeds_and_prompts(job_dir: Path) -> list[tuple[int, str]]:
    return [(scene.seed, scene.image_prompt) for scene in read_script(job_dir / "script").scenes]


def test_regenerating_with_a_new_prompt_keeps_the_seed(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    before = seeds_and_prompts(tmp_path)

    regenerate_scene(tmp_path, 2, "  a lit reef at night  ")

    after = seeds_and_prompts(tmp_path)
    assert after[1] == (before[1][0], "a lit reef at night")
    assert after[:1] + after[2:] == before[:1] + before[2:]


@pytest.mark.parametrize("prompt", [None, "", "  ", "same"])
def test_regenerating_without_a_new_prompt_draws_a_new_variant(
    tmp_path: Path, prompt: str | None
) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    script = read_script(tmp_path / "script")
    script.scenes[1].image_prompt = "same"
    write_script(script, tmp_path / "script")
    before = seeds_and_prompts(tmp_path)

    regenerate_scene(tmp_path, 2, prompt if prompt != "same" else " same ")

    after = seeds_and_prompts(tmp_path)
    assert after[1] == (before[1][0] + 1, "same")
    assert after[:1] + after[2:] == before[:1] + before[2:]


def test_regenerating_a_scene_that_does_not_exist_is_refused(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))

    with pytest.raises(JobError, match="scenes 1 to 6"):
        regenerate_scene(tmp_path, SCENES + 1)


def test_the_cli_reports_a_bad_scene(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["regenerate", str(tmp_path), "--scene", "2"]) == 1
    assert "has no script/script.json" in capsys.readouterr().err


def test_the_cli_needs_a_topic_or_a_job_to_resume() -> None:
    with pytest.raises(SystemExit):
        main(["run"])


def test_motion_loads_the_video_model_only_when_video_is_enabled() -> None:
    plain = template().node("motion")
    video = with_params(template(), "motion", video=True).node("motion")

    assert (model_of(plain), model_of(video)) == (None, "ltx-video")
