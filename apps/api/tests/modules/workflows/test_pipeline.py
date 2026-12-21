import json
from collections import Counter
from pathlib import Path

import pytest

from reelforge.cli import main
from reelforge.modules.workflows import model_of, template, with_params
from tests.modules.workflows.builders import needs_ffmpeg, outputs, run_pipeline
from tests.modules.workflows.fakes import SCENES, SPEECH_SECONDS, TOPIC, Models, fakes, probe

pytestmark = needs_ffmpeg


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
        "[1/8] topic",
        "[2/8] script",
        "[3/8] keyframes",
        "[4/8] depth",
        "[5/8] voice",
        "[6/8] subtitles",
        "[7/8] motion",
        "[8/8] assemble",
    ]
    assert not list((tmp_path / "assemble").glob("*tmp*"))
    metrics = json.loads((tmp_path / "metrics.json").read_text())
    assert list(metrics["steps"]) == [
        "topic",
        "script",
        "keyframes",
        "depth",
        "voice",
        "subtitles",
        "motion",
        "assemble",
    ]
    assert all(step["status"] == "done" for step in metrics["steps"].values())


def test_a_job_killed_mid_step_resumes_from_that_step(tmp_path: Path) -> None:
    killed = Models()
    with pytest.raises(KeyboardInterrupt):
        run_pipeline(TOPIC, tmp_path, fakes(killed, kill_voice_at=3))

    voice = sorted(path.name for path in (tmp_path / "voice").iterdir())
    assert voice == ["scene-01.wav", "scene-02.wav"]
    assert not list(tmp_path.rglob("*tmp*"))
    steps = json.loads((tmp_path / "metrics.json").read_text())["steps"]
    assert {name: step["status"] for name, step in steps.items()} == {
        "topic": "done",
        "script": "done",
        "keyframes": "done",
        "depth": "done",
        "voice": "failed",
    }
    assert killed.loaded == set()

    resumed = Models()
    progress: list[str] = []
    final = run_pipeline(TOPIC, tmp_path, fakes(resumed), progress.append)

    assert final.exists()
    assert progress[:4] == [
        "[1/8] topic already done",
        "[2/8] script already done",
        "[3/8] keyframes already done",
        "[4/8] depth already done",
    ]
    assert set(resumed.calls) == {"voice", "transcriber", "motion"}
    assert resumed.calls["voice"] == SCENES - 2


def test_a_finished_job_reruns_nothing(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    before = outputs(tmp_path)

    models = Models()
    run_pipeline(TOPIC, tmp_path, fakes(models))

    assert models.calls == Counter()
    assert outputs(tmp_path) == before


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
