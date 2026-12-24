import math
import tempfile
from collections.abc import Callable
from pathlib import Path

from reelforge.core.process import run_command
from reelforge.modules.providers.domain.media import ClipRequest
from reelforge.modules.providers.errors import (
    FfmpegFailedError,
    FfmpegMissingError,
    SceneNotVideoError,
)
from reelforge.modules.providers.infra.local.ltx_engine import LtxEngine, Shot
from reelforge.modules.providers.infra.local.parallax import FPS, HEIGHT, WIDTH, frame_count

RENDER_WIDTH = 512
RENDER_HEIGHT = 896
RENDER_FPS = 24
MAX_FRAMES = 193
MAX_STRETCH = 1.5
type ScenePrompts = Callable[[Path], dict[str, str]]


def render_frames(seconds: float, fps: int = RENDER_FPS, most: int = MAX_FRAMES) -> int:
    needed = math.ceil(round(seconds * fps, 6))
    return min(8 * math.ceil(max(needed - 1, 8) / 8) + 1, most)


def fit_command(
    generated: Path, frames: int, clip: ClipRequest, ffmpeg: str = "ffmpeg"
) -> list[str]:
    stretch = min(max(clip.seconds * RENDER_FPS / frames, 1.0), MAX_STRETCH)
    graph = (
        f"setpts={stretch:.6f}*PTS,fps={FPS},"
        f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={WIDTH}:{HEIGHT},tpad=stop=-1:stop_mode=clone,format=yuv420p"
    )
    return [
        ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-i",
        str(generated),
        "-vf",
        graph,
        "-frames:v",
        str(frame_count(clip.seconds)),
        "-r",
        str(FPS),
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "18",
        "-movflags",
        "+faststart",
        "-an",
        "-f",
        "mp4",
        str(clip.output),
    ]


class LtxVideoProvider:
    def __init__(self, prompts: ScenePrompts, engine: LtxEngine | None = None) -> None:
        self.scene_prompts = prompts
        self.prompts: dict[str, str] = {}
        self.engine = engine or LtxEngine()

    def render(self, clip: ClipRequest) -> None:
        scene = clip.keyframe.stem
        prompts = self.prompts or self.scene_prompts(clip.keyframe.parent.parent)
        if scene not in prompts:
            raise SceneNotVideoError(scene)
        if not self.prompts:
            self.engine.encode(list(prompts.values()))
            self.prompts = prompts
        frames = render_frames(clip.seconds)
        with tempfile.TemporaryDirectory() as folder:
            generated = Path(folder) / "clip.mp4"
            self.engine.animate(
                Shot(
                    prompt=prompts[scene],
                    image=clip.keyframe,
                    width=RENDER_WIDTH,
                    height=RENDER_HEIGHT,
                    frames=frames,
                    fps=RENDER_FPS,
                    output=generated,
                )
            )
            try:
                result = run_command(fit_command(generated, frames, clip))
            except FileNotFoundError as error:
                raise FfmpegMissingError from error
        if result.returncode != 0:
            raise FfmpegFailedError(clip.output.name, result.stderr.strip())

    def unload(self) -> None:
        self.engine.unload()
        self.prompts = {}
