"""Step 5, `subtitles`: each voice `scene-NN.wav` becomes `scene-NN.json` in the node's folder."""

from pathlib import Path

from pydantic import BaseModel

from reelforge.pipeline.files import OnScene, no_progress, write_atomic
from reelforge.pipeline.script import read_script
from reelforge.pipeline.voice import wav_path
from reelforge.providers.transcribe import TranscribeProvider, Word


class SubtitlesError(Exception):
    """The step failed; the message says why and is shown to the user."""


class Subtitles(BaseModel):
    """`scene-NN.json`, read by `assemble` (docs/architecture/pipeline.md)."""

    words: list[Word]


def transcribe_scenes(
    wavs: list[Path],
    folder: Path,
    transcriber: TranscribeProvider,
    on_scene: OnScene = no_progress,
) -> list[Path]:
    """Time the words of every WAV that has no subtitles yet."""
    missing = [wav.name for wav in wavs if not wav.exists()]
    if missing:
        raise SubtitlesError(
            f"Missing voice files: {', '.join(missing)}. Run the voice step first."
        )
    paths = []
    for number, wav in enumerate(wavs, start=1):
        path = subtitles_path(folder, number)
        if not path.exists():
            write_subtitles(Subtitles(words=transcriber.transcribe(wav)), path)
            on_scene()
        paths.append(path)
    return paths


def subtitles_path(folder: Path, scene: int) -> Path:
    return folder / f"scene-{scene:02d}.json"


def write_subtitles(subtitles: Subtitles, path: Path) -> Path:
    """Write the JSON atomically."""
    return write_atomic(path, subtitles.model_dump_json(indent=2) + "\n")


def run(
    script: Path,
    voice: Path,
    folder: Path,
    transcriber: TranscribeProvider,
    on_scene: OnScene = no_progress,
) -> list[Path]:
    count = len(read_script(script).scenes)
    wavs = [wav_path(voice, number) for number in range(1, count + 1)]
    return transcribe_scenes(wavs, folder, transcriber, on_scene)
