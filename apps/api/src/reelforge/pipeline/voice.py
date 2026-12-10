"""Step 4, `voice`: each scene's narration becomes `voice/scene-NN.wav`."""

import wave
from pathlib import Path

from reelforge.pipeline.files import atomic_path
from reelforge.pipeline.script import Script
from reelforge.providers.voice import Speech, VoiceProvider


def speak_scenes(script: Script, job_dir: Path, voice: VoiceProvider) -> list[Path]:
    """Speak every scene that has no WAV yet, one call each."""
    paths = []
    for number, scene in enumerate(script.scenes, start=1):
        path = wav_path(job_dir, number)
        if not path.exists():
            write_wav(voice.speak(scene.narration), path)
        paths.append(path)
    return paths


def wav_path(job_dir: Path, scene: int) -> Path:
    return job_dir / "voice" / f"scene-{scene:02d}.wav"


def write_wav(speech: Speech, path: Path) -> Path:
    """Write a mono 16-bit PCM WAV atomically."""
    with atomic_path(path) as temporary, wave.open(str(temporary), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(speech.sample_rate)
        out.writeframes(speech.pcm)
    return path


def run(job_dir: Path, voice: VoiceProvider) -> list[Path]:
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    return speak_scenes(script, job_dir, voice)
