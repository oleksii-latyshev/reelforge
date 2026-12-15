import json
from pathlib import Path

import pytest

from reelforge.pipeline.subtitles import Subtitles, SubtitlesError, run
from reelforge.providers.local.whisper import WhisperProvider, words
from reelforge.providers.transcribe import Word


def write_voice(job_dir: Path) -> None:
    """Empty stand-ins: the fake transcriber never reads them."""
    (job_dir / "voice").mkdir()
    for n in range(1, 7):
        (job_dir / "voice" / f"scene-{n:02d}.wav").touch()


class FakeTranscriber:
    """Returns one word per call, named after the WAV, and records every call."""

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


def test_run_writes_word_timings_per_scene(job_dir: Path) -> None:
    write_voice(job_dir)
    transcriber = FakeTranscriber()

    paths = run(job_dir / "script", job_dir / "voice", job_dir / "subtitles", transcriber)

    assert [path.name for path in paths] == [f"scene-{n:02d}.json" for n in range(1, 7)]
    assert [audio.name for audio in transcriber.audio] == [
        f"scene-{n:02d}.wav" for n in range(1, 7)
    ]
    assert json.loads(paths[1].read_text()) == {
        "words": [{"text": "scene-02", "start": 0.0, "end": 0.5}]
    }
    assert Subtitles.model_validate_json(paths[0].read_text()).words[0].end == 0.5


def test_missing_voice_files_fail_before_transcribing(job_dir: Path) -> None:
    transcriber = FakeTranscriber()

    with pytest.raises(SubtitlesError, match="scene-01.wav, .*Run the voice step first"):
        run(job_dir / "script", job_dir / "voice", job_dir / "subtitles", transcriber)

    assert transcriber.audio == []


def test_provider_error_writes_nothing(job_dir: Path) -> None:
    write_voice(job_dir)
    transcriber = FakeTranscriber(fail=True)

    with pytest.raises(RuntimeError, match="Whisper failed"):
        run(job_dir / "script", job_dir / "voice", job_dir / "subtitles", transcriber)

    assert not (job_dir / "subtitles").exists()


def test_whisper_segments_become_words() -> None:
    result = {
        "text": " Octopuses have three hearts.",
        "segments": [
            {"words": [{"word": " Octopuses", "start": 0.0, "end": 0.62, "probability": 0.9}]},
            {
                "words": [
                    {"word": " have", "start": 0.62, "end": 0.8},
                    {"word": " ", "start": 0.8, "end": 0.8},
                ]
            },
            {"text": "no words"},
        ],
    }

    assert words(result) == [
        Word(text="Octopuses", start=0.0, end=0.62),
        Word(text="have", start=0.62, end=0.8),
    ]


def test_unloading_a_model_that_was_never_loaded_is_a_no_op() -> None:
    WhisperProvider().unload()
