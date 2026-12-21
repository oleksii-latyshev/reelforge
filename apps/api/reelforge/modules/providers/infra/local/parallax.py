import math
import subprocess
from dataclasses import dataclass

from reelforge.modules.providers.domain.media import CameraMove, ClipRequest
from reelforge.modules.providers.errors import (
    FfmpegFailedError,
    FfmpegMissingError,
    InvalidClipLengthError,
)

WIDTH = 1080
HEIGHT = 1920
FPS = 30
PARALLAX = 0.04
PUSH_IN = 0.12
PAN_ZOOM = 1.15
DEPTH_BLUR = 1 / 180


def frame_count(seconds: float, fps: int = FPS) -> int:
    if seconds <= 0:
        raise InvalidClipLengthError(seconds)
    return math.ceil(round(seconds * fps, 6))


def displacement(move: CameraMove, shift: int) -> tuple[str, str]:
    near = f"{shift}*p(X,Y)/255"
    if move == "push_in":
        return f"128-{near}*(X-W/2)/(W/2)", f"128-{near}*(Y-H/2)/(W/2)"
    sign = "+" if move == "pan_right" else "-"
    return f"128{sign}{near}", "128"


def window(move: CameraMove, shift: int, frames: int) -> dict[str, str]:
    progress = f"(1-cos(PI*on/{max(frames - 1, 1)}))/2"
    if move == "push_in":
        width, height = f"W/(1+{PUSH_IN}*{progress})", f"H/(1+{PUSH_IN}*{progress})"
        left, top = f"(W-{width})/2", f"(H-{height})/2"
    else:
        width, height = f"W/{PAN_ZOOM}", f"H/{PAN_ZOOM}"
        travel = f"(W-{width}-{shift})"
        left = f"{travel}*{progress}" if move == "pan_right" else f"{shift}+{travel}*(1-{progress})"
        top = f"(H-{height})/2"
    right, bottom = f"{left}+{width}", f"{top}+{height}"
    return {
        "x0": left,
        "y0": top,
        "x1": right,
        "y1": top,
        "x2": left,
        "y2": bottom,
        "x3": right,
        "y3": bottom,
    }


@dataclass(frozen=True)
class Canvas:
    width: int = WIDTH
    height: int = HEIGHT
    fps: int = FPS


CANVAS = Canvas()


def build_command(
    clip: ClipRequest, *, ffmpeg: str = "ffmpeg", canvas: Canvas = CANVAS
) -> list[str]:
    width, height, fps = canvas.width, canvas.height, canvas.fps
    move = clip.move
    frames = frame_count(clip.seconds, fps)
    shift = round(PARALLAX * width)
    x_map, y_map = displacement(move, shift)
    ramp = (
        f"loop=loop=-1:size=1,setpts=N/{fps}/TB,"
        f"eq=contrast='(1-cos(PI*n/{max(frames - 1, 1)}))/2':eval=frame,"
        "lut=c0='val+1',format=gbrp"
    )
    corners = ":".join(f"{key}='{value}'" for key, value in window(move, shift, frames).items())
    graph = ";".join(
        [
            f"[1:v]format=gray,scale={width}:{height},gblur=sigma={width * DEPTH_BLUR:g},"
            "split[dx][dy]",
            f"[dx]geq=lum='{x_map}',{ramp}[xmap]",
            f"[dy]geq=lum='{y_map}',{ramp}[ymap]",
            f"[0:v]scale={width}:{height}:flags=lanczos,format=gbrp[image]",
            f"[image][xmap][ymap]displace=edge=smear,"
            f"perspective={corners}:interpolation=cubic:eval=frame,format=yuv420p[clip]",
        ]
    )
    return [
        ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-loop",
        "1",
        "-framerate",
        str(fps),
        "-i",
        str(clip.keyframe),
        "-i",
        str(clip.depth),
        "-filter_complex",
        graph,
        "-map",
        "[clip]",
        "-frames:v",
        str(frames),
        "-r",
        str(fps),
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


class ParallaxProvider:
    def __init__(self, ffmpeg: str = "ffmpeg", canvas: Canvas = CANVAS) -> None:
        self.ffmpeg = ffmpeg
        self.canvas = canvas

    def render(self, clip: ClipRequest) -> None:
        command = build_command(clip, ffmpeg=self.ffmpeg, canvas=self.canvas)
        try:
            result = subprocess.run(command, capture_output=True, text=True, check=False)  # noqa: S603
        except FileNotFoundError as error:
            raise FfmpegMissingError from error
        if result.returncode != 0:
            raise FfmpegFailedError(clip.output.name, result.stderr.strip())
