from pathlib import Path

from reelforge.modules.steps.domain.alignment import align
from reelforge.modules.steps.domain.layout import subtitles_path, wav_path
from reelforge.modules.steps.domain.requests import SubtitlesRequest
from reelforge.modules.steps.domain.subtitles import Subtitles
from reelforge.modules.steps.errors import VoiceFilesMissingError
from reelforge.modules.steps.infra.documents import read_script, write_subtitles


def run_subtitles(request: SubtitlesRequest) -> list[Path]:
    scenes = read_script(request.script).scenes
    wavs = [wav_path(request.voice, number) for number in range(1, len(scenes) + 1)]
    missing = [wav.name for wav in wavs if not wav.exists()]
    if missing:
        raise VoiceFilesMissingError(missing)
    paths = []
    for number, (scene, wav) in enumerate(zip(scenes, wavs, strict=True), start=1):
        path = subtitles_path(request.folder, number)
        if not path.exists():
            heard = request.transcriber.transcribe(wav)
            write_subtitles(Subtitles(words=align(scene.narration, heard)), path)
            request.on_scene()
        paths.append(path)
    return paths
