from pathlib import Path

import pytest

from reelforge.modules.steps import AssembleError, AssembleRequest, run_assemble
from reelforge.modules.steps.domain.subtitles import Caption, scene_captions
from reelforge.modules.steps.domain.video import Overlay, build_command
from reelforge.providers.transcribe import Word


def words(*timed: tuple[str, float, float]) -> list[Word]:
    return [Word(text=text, start=start, end=end) for text, start, end in timed]


def test_captions_hold_three_words_and_break_after_punctuation() -> None:
    spoken = words(
        ("Octopuses", 0.0, 0.5),
        ("have", 0.5, 0.7),
        ("three", 0.7, 1.0),
        ("hearts.", 1.0, 1.4),
        ("Two", 1.8, 2.0),
        ("pump", 2.0, 2.3),
    )

    captions = scene_captions(spoken, offset=10.0, length=3.0)

    assert captions == [
        Caption("Octopuses have three", 10.0, 11.0),
        Caption("hearts.", 11.0, 11.8),
        Caption("Two pump", 11.8, 12.7),
    ]


def test_the_last_caption_ends_with_its_scene() -> None:
    captions = scene_captions(words(("Done.", 0.0, 0.9)), offset=0.0, length=1.0)
    assert captions == [Caption("Done.", 0.0, 1.0)]


def test_a_scene_without_words_has_no_captions() -> None:
    assert scene_captions([], offset=0.0, length=2.0) == []


def test_missing_inputs_are_named_before_anything_runs(job_dir: Path) -> None:
    with pytest.raises(AssembleError, match="Missing motion/scene-01.mp4, voice/scene-01.wav"):
        run_assemble(
            AssembleRequest(
                job_dir / "script",
                job_dir / "motion",
                job_dir / "voice",
                job_dir / "subtitles",
                job_dir / "assemble",
            )
        )
    assert not (job_dir / "assemble").exists()


def test_build_command_lays_each_caption_over_its_time(tmp_path: Path) -> None:
    clips = [tmp_path / "a.mp4", tmp_path / "b.mp4"]
    wavs = [tmp_path / "a.wav", tmp_path / "b.wav"]
    overlay = Overlay(tmp_path / "c.png", 100, 1200, Caption("Hi", 1.0, 2.5))

    command = build_command(clips, wavs, [overlay], tmp_path / "out.mp4")

    graph = command[command.index("-filter_complex") + 1]
    assert "[v0][a0][v1][a1]concat=n=2:v=1:a=1[c0][audio]" in graph
    assert "[c0][4:v]overlay=x=100:y=1200:enable='gte(t,1.000)*lt(t,2.500)'[c1]" in graph
    assert graph.endswith("[c1]format=yuv420p[video]")
