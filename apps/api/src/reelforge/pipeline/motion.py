"""Step `motion`: each scene's keyframe and depth map become `motion/scene-NN.mp4`.

A clip lasts as long as the scene's voice-over, read from `voice/scene-NN.wav`, so this step runs
after `voice` (docs/architecture/pipeline.md).
"""

import os
import wave
from collections.abc import Sequence
from pathlib import Path

from reelforge.pipeline.script import Script
from reelforge.providers.motion import CameraMove, MotionError, MotionProvider

# Alternating push-ins and pans, so neighbouring scenes never move the same way.
CAMERA_MOVES: tuple[CameraMove, ...] = ("push_in", "pan_right", "push_in", "pan_left")


def camera_move(number: int) -> CameraMove:
    return CAMERA_MOVES[(number - 1) % len(CAMERA_MOVES)]


def motion_path(job_dir: Path, number: int) -> Path:
    return job_dir / "motion" / f"scene-{number:02d}.mp4"


def voice_seconds(job_dir: Path, number: int) -> float:
    path = job_dir / "voice" / f"scene-{number:02d}.wav"
    if not path.exists():
        raise MotionError(f"{path.name} is missing from voice/; run the voice step first.")
    with wave.open(str(path), "rb") as audio:
        return audio.getnframes() / audio.getframerate()


def run(
    job_dir: Path,
    motion: MotionProvider,
    seconds: Sequence[float] | None = None,
    video: MotionProvider | None = None,
) -> list[Path]:
    """Render every scene's clip; `seconds` overrides the lengths read from the voice WAVs.

    Scenes marked `motion: video` are rendered by `video`, which is opt-in (LTX-Video).
    """
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    count = len(script.scenes)
    for number, scene in enumerate(script.scenes, start=1):
        if scene.motion == "video" and video is None:
            raise MotionError(
                f"Scene {number} asks for motion 'video'; run with --video to render it with "
                "LTX-Video (experimental), or set it to 'parallax' in script.json."
            )
    if seconds is None:
        seconds = [voice_seconds(job_dir, number) for number in range(1, count + 1)]
    if len(seconds) != count:
        raise MotionError(f"Got {len(seconds)} clip lengths for {count} scenes.")
    paths = []
    for number, (scene, length) in enumerate(zip(script.scenes, seconds, strict=True), start=1):
        provider = video if scene.motion == "video" and video is not None else motion
        path = motion_path(job_dir, number)
        path.parent.mkdir(parents=True, exist_ok=True)
        # Rendered under a temporary name, then renamed, so a crash never leaves a clip that
        # looks finished.
        temporary = path.with_suffix(".tmp.mp4")
        provider.render(
            job_dir / "keyframes" / f"scene-{number:02d}.png",
            job_dir / "depth" / f"scene-{number:02d}.png",
            camera_move(number),
            length,
            temporary,
        )
        os.replace(temporary, path)
        paths.append(path)
    return paths
