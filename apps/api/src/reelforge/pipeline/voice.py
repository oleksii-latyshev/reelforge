"""Step 4, `voice`: each scene's narration becomes `scene-NN.wav` in the node's folder."""

import wave
from pathlib import Path

from reelforge.pipeline.files import OnScene, atomic_path, no_progress
from reelforge.pipeline.script import Script, read_script
from reelforge.providers.voice import Speech, VoiceProvider


def speak_scenes(
    script_model: Script, folder: Path, voice: VoiceProvider, on_scene: OnScene = no_progress
) -> list[Path]:
    """Speak every scene that has no WAV yet, one call each."""
    paths = []
    for number, scene in enumerate(script_model.scenes, start=1):
        path = wav_path(folder, number)
        if not path.exists():
            write_wav(voice.speak(scene.narration), path)
            on_scene()
        paths.append(path)
    return paths


def wav_path(folder: Path, scene: int) -> Path:
    return folder / f"scene-{scene:02d}.wav"


def write_wav(speech: Speech, path: Path) -> Path:
    """Write a mono 16-bit PCM WAV atomically."""
    with atomic_path(path) as temporary, wave.open(str(temporary), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(speech.sample_rate)
        out.writeframes(speech.pcm)
    return path


def run(
    script: Path, folder: Path, voice: VoiceProvider, on_scene: OnScene = no_progress
) -> list[Path]:
    return speak_scenes(read_script(script), folder, voice, on_scene)
