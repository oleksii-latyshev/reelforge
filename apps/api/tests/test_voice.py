import wave
from pathlib import Path

import pytest

from reelforge.pipeline.script import Script
from reelforge.pipeline.voice import run
from reelforge.providers.voice import Speech

SAMPLE_RATE = 24000


class FakeVoice:
    """Returns a tenth of a second of silence per word and records every call."""

    def __init__(self, fail_on: int | None = None) -> None:
        self.texts: list[str] = []
        self.unloaded = 0
        self.fail_on = fail_on

    def speak(self, text: str) -> Speech:
        self.texts.append(text)
        if len(self.texts) == self.fail_on:
            raise RuntimeError("Kokoro failed")
        frames = len(text.split()) * SAMPLE_RATE // 10
        return Speech(pcm=b"\x00\x00" * frames, sample_rate=SAMPLE_RATE)

    def unload(self) -> None:
        self.unloaded += 1


def test_run_writes_one_pcm_wav_per_scene(job_dir: Path) -> None:
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text())
    voice = FakeVoice()

    paths = run(job_dir, voice)

    assert [path.name for path in paths] == [f"scene-{n:02d}.wav" for n in range(1, 7)]
    assert voice.texts == [scene.narration for scene in script.scenes]
    assert voice.unloaded == 1
    with wave.open(str(paths[0]), "rb") as wav:
        assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) == (1, 2, SAMPLE_RATE)
        assert wav.getnframes() / wav.getframerate() == pytest.approx(1.1)
    assert sorted(path.name for path in (job_dir / "voice").iterdir()) == [p.name for p in paths]


def test_provider_error_still_unloads_and_leaves_no_partial_file(job_dir: Path) -> None:
    voice = FakeVoice(fail_on=3)

    with pytest.raises(RuntimeError, match="Kokoro failed"):
        run(job_dir, voice)

    assert voice.unloaded == 1
    assert sorted(path.name for path in (job_dir / "voice").iterdir()) == [
        "scene-01.wav",
        "scene-02.wav",
    ]
