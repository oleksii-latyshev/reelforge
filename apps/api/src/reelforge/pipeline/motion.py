"""Step `motion`: each scene's keyframe and depth map become `motion/scene-NN.mp4`.

A clip lasts as long as the scene's voice-over, read from `voice/scene-NN.wav`, so this step runs
after `voice` (docs/architecture/pipeline.md).
"""

import wave
from collections.abc import Sequence
from pathlib import Path

from reelforge.pipeline.files import atomic_path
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
    """Render every scene that has no clip yet; `seconds` overrides the voice WAVs' lengths.

    Scenes marked `motion: video` are rendered by `video`, which is opt-in (LTX-Video). It starts
    its model on its first scene, so a resumed step whose video clips all exist never loads it.
    """
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    count = len(script.scenes)
    for number, scene in enumerate(script.scenes, start=1):
        if scene.motion == "video" and video is None:
            raise MotionError(
                f"Scene {number} asks for motion 'video'; run with --video to render it with "
                "LTX-Video (experimental), or set it to 'parallax' in script.json."
            )
    if seconds is not None and len(seconds) != count:
        raise MotionError(f"Got {len(seconds)} clip lengths for {count} scenes.")
    paths = [motion_path(job_dir, number) for number in range(1, count + 1)]
    missing = [(number, path) for number, path in enumerate(paths, start=1) if not path.exists()]
    lengths = {
        number: seconds[number - 1] if seconds is not None else voice_seconds(job_dir, number)
        for number, _ in missing
    }
    for number, path in missing:
        scene = script.scenes[number - 1]
        provider = video if scene.motion == "video" and video is not None else motion
        with atomic_path(path) as temporary:
            provider.render(
                job_dir / "keyframes" / f"scene-{number:02d}.png",
                job_dir / "depth" / f"scene-{number:02d}.png",
                camera_move(number),
                lengths[number],
                temporary,
            )
    return paths
