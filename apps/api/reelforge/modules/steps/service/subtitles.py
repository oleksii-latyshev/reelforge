from pathlib import Path

from reelforge.modules.steps.domain.layout import subtitles_path, wav_path
from reelforge.modules.steps.domain.progress import OnScene, no_progress
from reelforge.modules.steps.domain.subtitles import Subtitles
from reelforge.modules.steps.errors import VoiceFilesMissingError
from reelforge.modules.steps.infra.documents import read_script, write_subtitles
from reelforge.providers.transcribe import TranscribeProvider


def transcribe_scenes(
    wavs: list[Path],
    folder: Path,
    transcriber: TranscribeProvider,
    on_scene: OnScene = no_progress,
) -> list[Path]:
    missing = [wav.name for wav in wavs if not wav.exists()]
    if missing:
        raise VoiceFilesMissingError(missing)
    paths = []
    for number, wav in enumerate(wavs, start=1):
        path = subtitles_path(folder, number)
        if not path.exists():
            write_subtitles(Subtitles(words=transcriber.transcribe(wav)), path)
            on_scene()
        paths.append(path)
    return paths


def run_subtitles(  # noqa: PLR0913, PLR0917
    script: Path,
    voice: Path,
    folder: Path,
    transcriber: TranscribeProvider,
    on_scene: OnScene = no_progress,
) -> list[Path]:
    count = len(read_script(script).scenes)
    wavs = [wav_path(voice, number) for number in range(1, count + 1)]
    return transcribe_scenes(wavs, folder, transcriber, on_scene)
