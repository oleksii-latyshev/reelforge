"""Step 5, `subtitles`: each `voice/scene-NN.wav` becomes `subtitles/scene-NN.json`."""

import os
from pathlib import Path

from pydantic import BaseModel

from reelforge.pipeline.script import Script
from reelforge.pipeline.voice import wav_path
from reelforge.providers.transcribe import TranscribeProvider, Word


class SubtitlesError(Exception):
    """The step failed; the message says why and is shown to the user."""


class Subtitles(BaseModel):
    """`subtitles/scene-NN.json`, read by `assemble` (docs/architecture/pipeline.md)."""

    words: list[Word]


def transcribe_scenes(
    wavs: list[Path], job_dir: Path, transcriber: TranscribeProvider
) -> list[Path]:
    """Time the words of every WAV and unload the model afterwards, also on failure."""
    missing = [wav.name for wav in wavs if not wav.exists()]
    if missing:
        raise SubtitlesError(
            f"Missing voice files: {', '.join(missing)}. Run the voice step first."
        )
    try:
        return [
            write_subtitles(
                Subtitles(words=transcriber.transcribe(wav)), subtitles_path(job_dir, number)
            )
            for number, wav in enumerate(wavs, start=1)
        ]
    finally:
        transcriber.unload()


def subtitles_path(job_dir: Path, scene: int) -> Path:
    return job_dir / "subtitles" / f"scene-{scene:02d}.json"


def write_subtitles(subtitles: Subtitles, path: Path) -> Path:
    """Write the JSON atomically: a temporary file, then a rename."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".json.tmp")
    temporary.write_text(subtitles.model_dump_json(indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)
    return path


def run(job_dir: Path, transcriber: TranscribeProvider) -> list[Path]:
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    wavs = [wav_path(job_dir, number) for number in range(1, len(script.scenes) + 1)]
    return transcribe_scenes(wavs, job_dir, transcriber)
