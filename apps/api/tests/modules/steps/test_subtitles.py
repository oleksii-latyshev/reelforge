from pathlib import Path

import pytest

from reelforge.modules.steps import SubtitlesError, SubtitlesRequest, read_script, run_subtitles
from reelforge.modules.steps.domain.subtitles import Subtitles
from tests.modules.steps.builders import write_voice
from tests.modules.steps.fakes import FakeTranscriber


def subtitles_request(job_dir: Path, transcriber: FakeTranscriber) -> SubtitlesRequest:
    return SubtitlesRequest(
        job_dir / "script", job_dir / "voice", job_dir / "subtitles", transcriber
    )


def test_run_writes_word_timings_per_scene(job_dir: Path) -> None:
    write_voice(job_dir)
    transcriber = FakeTranscriber()

    paths = run_subtitles(subtitles_request(job_dir, transcriber))

    assert [path.name for path in paths] == [f"scene-{n:02d}.json" for n in range(1, 7)]
    assert [audio.name for audio in transcriber.audio] == [
        f"scene-{n:02d}.wav" for n in range(1, 7)
    ]
    words = Subtitles.model_validate_json(paths[1].read_text()).words
    assert " ".join(word.text for word in words) == (
        read_script(job_dir / "script").scenes[1].narration
    )
    assert (words[0].start, words[-1].end) == (0.0, 0.5)


def test_missing_voice_files_fail_before_transcribing(job_dir: Path) -> None:
    transcriber = FakeTranscriber()

    with pytest.raises(SubtitlesError, match="scene-01.wav, .*Run the voice step first"):
        run_subtitles(subtitles_request(job_dir, transcriber))

    assert transcriber.audio == []


def test_provider_error_writes_nothing(job_dir: Path) -> None:
    write_voice(job_dir)
    transcriber = FakeTranscriber(fail=True)

    with pytest.raises(RuntimeError, match="Whisper failed"):
        run_subtitles(subtitles_request(job_dir, transcriber))

    assert not (job_dir / "subtitles").exists()
