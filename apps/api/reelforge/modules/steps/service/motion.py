from pathlib import Path

from reelforge.modules.providers import ClipRequest
from reelforge.modules.steps.domain.layout import depth_path, keyframe_path, motion_path, wav_path
from reelforge.modules.steps.domain.rendering import camera_move
from reelforge.modules.steps.domain.requests import MotionRequest
from reelforge.modules.steps.errors import (
    ClipLengthsMismatchError,
    VideoMotionNotEnabledError,
    VoiceMissingError,
)
from reelforge.modules.steps.infra.documents import read_script
from reelforge.modules.steps.infra.files import atomic_path, wav_seconds


def voice_seconds(voice: Path, number: int) -> float:
    path = wav_path(voice, number)
    if not path.exists():
        raise VoiceMissingError(path.name, voice.name)
    return wav_seconds(path)


def run_motion(request: MotionRequest) -> list[Path]:
    script_model = read_script(request.script)
    count = len(script_model.scenes)
    for number, scene in enumerate(script_model.scenes, start=1):
        if scene.motion == "video" and request.video is None:
            raise VideoMotionNotEnabledError(number)
    seconds = request.seconds
    if seconds is not None and len(seconds) != count:
        raise ClipLengthsMismatchError(len(seconds), count)
    paths = [motion_path(request.folder, number) for number in range(1, count + 1)]
    missing = [(number, path) for number, path in enumerate(paths, start=1) if not path.exists()]
    lengths = {
        number: seconds[number - 1] if seconds is not None else voice_seconds(request.voice, number)
        for number, _ in missing
    }
    for number, path in missing:
        scene = script_model.scenes[number - 1]
        video = request.video
        provider = video if scene.motion == "video" and video is not None else request.motion
        with atomic_path(path) as temporary:
            provider.render(
                ClipRequest(
                    keyframe_path(request.keyframes, number),
                    depth_path(request.depth, number),
                    camera_move(number),
                    lengths[number],
                    temporary,
                )
            )
        request.on_scene()
    return paths
