import wave
from pathlib import Path

import pytest

from reelforge.modules.steps import Script, run_voice
from tests.modules.steps.fakes import SAMPLE_RATE, FakeVoice


def test_run_writes_one_pcm_wav_per_scene(job_dir: Path) -> None:
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text())
    voice = FakeVoice()

    paths = run_voice(job_dir / "script", job_dir / "voice", voice)

    assert [path.name for path in paths] == [f"scene-{n:02d}.wav" for n in range(1, 7)]
    assert voice.texts == [scene.narration for scene in script.scenes]
    with wave.open(str(paths[0]), "rb") as wav:
        assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) == (1, 2, SAMPLE_RATE)
        assert wav.getnframes() / wav.getframerate() == pytest.approx(1.1)
    assert sorted(path.name for path in (job_dir / "voice").iterdir()) == [p.name for p in paths]


def test_provider_error_leaves_no_partial_file(job_dir: Path) -> None:
    voice = FakeVoice(fail_on=3)

    with pytest.raises(RuntimeError, match="Kokoro failed"):
        run_voice(job_dir / "script", job_dir / "voice", voice)

    assert sorted(path.name for path in (job_dir / "voice").iterdir()) == [
        "scene-01.wav",
        "scene-02.wav",
    ]
