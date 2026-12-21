from pathlib import Path

from reelforge.modules.providers import VoiceProvider
from reelforge.modules.steps.domain.layout import wav_path
from reelforge.modules.steps.domain.progress import OnScene, no_progress
from reelforge.modules.steps.domain.script import Script
from reelforge.modules.steps.infra.documents import read_script
from reelforge.modules.steps.infra.files import write_wav


def speak_scenes(
    script_model: Script, folder: Path, voice: VoiceProvider, on_scene: OnScene = no_progress
) -> list[Path]:
    paths = []
    for number, scene in enumerate(script_model.scenes, start=1):
        path = wav_path(folder, number)
        if not path.exists():
            write_wav(voice.speak(scene.narration), path)
            on_scene()
        paths.append(path)
    return paths


def run_voice(
    script: Path, folder: Path, voice: VoiceProvider, on_scene: OnScene = no_progress
) -> list[Path]:
    return speak_scenes(read_script(script), folder, voice, on_scene)
