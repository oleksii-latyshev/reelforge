from hashlib import sha256
from pathlib import Path

CHARACTER_FILES = "character-*.png"


def keyframe_path(folder: Path, number: int) -> Path:
    return folder / f"scene-{number:02d}.png"


def character_path(folder: Path, prompt: str) -> Path:
    return folder / f"character-{sha256(prompt.encode()).hexdigest()[:8]}.png"


def depth_path(folder: Path, number: int) -> Path:
    return folder / f"scene-{number:02d}.png"


def wav_path(folder: Path, scene: int) -> Path:
    return folder / f"scene-{scene:02d}.wav"


def subtitles_path(folder: Path, scene: int) -> Path:
    return folder / f"scene-{scene:02d}.json"


def motion_path(folder: Path, number: int) -> Path:
    return folder / f"scene-{number:02d}.mp4"


def final_path(folder: Path) -> Path:
    return folder / "final.mp4"


def scene_files(clips: Path, voice: Path, subtitles: Path, number: int) -> tuple[Path, Path, Path]:
    return (
        motion_path(clips, number),
        wav_path(voice, number),
        subtitles_path(subtitles, number),
    )
