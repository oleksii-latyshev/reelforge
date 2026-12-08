"""Depth parallax rendered by ffmpeg, the local `MotionProvider`. Needs the `ffmpeg` binary.

The keyframe is upscaled to the output size and warped with ffmpeg's `displace` filter: each pixel
shifts in proportion to its depth, so near things move further than far ones. The shift grows from
nothing to its full size over the clip. A moving window (`perspective`, with sub-pixel
interpolation) then pushes in or pans across the warped frame.

`displace` reads a shift of `value - 128` pixels from two greyscale maps, one per axis. The maps
are drawn once from the depth map with `geq` and repeated for every frame; `eq` scales them
towards 128 by the clip's progress. `eq` rounds 128 down to 127, so `lut` adds the pixel back.
"""

import math
import subprocess
from pathlib import Path

from reelforge.providers.motion import CameraMove, MotionError

WIDTH = 1080
HEIGHT = 1920
FPS = 30
# How far the nearest pixels move against the farthest by the end of a clip, as a share of the
# frame width (43 px at 1080).
PARALLAX = 0.04
# Push-in: the frame is this much larger at the end of the clip.
PUSH_IN = 0.12
# Pan: the window is the frame divided by this, so it has room to travel.
PAN_ZOOM = 1.15
# Blurring the depth map smooths the warp at depth edges, such as a character's outline.
DEPTH_BLUR = 1 / 180


def frame_count(seconds: float, fps: int = FPS) -> int:
    """Frames a clip needs so it is never shorter than `seconds`."""
    if seconds <= 0:
        raise ValueError(f"A clip needs a positive length, not {seconds} s.")
    return math.ceil(round(seconds * fps, 6))


def displacement(move: CameraMove, shift: int) -> tuple[str, str]:
    """`geq` expressions for the x and y maps at the end of the clip; `p(X,Y)` is the depth."""
    near = f"{shift}*p(X,Y)/255"
    if move == "push_in":
        # Near pixels spread out from the centre faster than far ones.
        return f"128-{near}*(X-W/2)/(W/2)", f"128-{near}*(Y-H/2)/(W/2)"
    # The window travels the other way, so near pixels overtake the background.
    sign = "+" if move == "pan_right" else "-"
    return f"128{sign}{near}", "128"


def window(move: CameraMove, shift: int, frames: int) -> dict[str, str]:
    """`perspective` corners: the part of the warped frame shown at output frame `on`."""
    progress = f"(1-cos(PI*on/{max(frames - 1, 1)}))/2"
    if move == "push_in":
        width, height = f"W/(1+{PUSH_IN}*{progress})", f"H/(1+{PUSH_IN}*{progress})"
        left, top = f"(W-{width})/2", f"(H-{height})/2"
    else:
        width, height = f"W/{PAN_ZOOM}", f"H/{PAN_ZOOM}"
        # Keep `shift` pixels clear on the side the displaced pixels are read from.
        travel = f"(W-{width}-{shift})"
        left = f"{travel}*{progress}" if move == "pan_right" else f"{shift}+{travel}*(1-{progress})"
        top = f"(H-{height})/2"
    right, bottom = f"{left}+{width}", f"{top}+{height}"
    return {
        "x0": left, "y0": top,
        "x1": right, "y1": top,
        "x2": left, "y2": bottom,
        "x3": right, "y3": bottom,
    }  # fmt: skip


def build_command(
    keyframe: Path,
    depth: Path,
    move: CameraMove,
    seconds: float,
    output: Path,
    *,
    ffmpeg: str = "ffmpeg",
    width: int = WIDTH,
    height: int = HEIGHT,
    fps: int = FPS,
) -> list[str]:
    frames = frame_count(seconds, fps)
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
        ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-loop", "1", "-framerate", str(fps), "-i", str(keyframe),
        "-i", str(depth),
        "-filter_complex", graph,
        "-map", "[clip]", "-frames:v", str(frames), "-r", str(fps),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-movflags", "+faststart", "-an", "-f", "mp4", str(output),
    ]  # fmt: skip


class ParallaxProvider:
    def __init__(
        self, ffmpeg: str = "ffmpeg", width: int = WIDTH, height: int = HEIGHT, fps: int = FPS
    ) -> None:
        self.ffmpeg = ffmpeg
        self.width = width
        self.height = height
        self.fps = fps

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        command = build_command(
            keyframe,
            depth,
            move,
            seconds,
            output,
            ffmpeg=self.ffmpeg,
            width=self.width,
            height=self.height,
            fps=self.fps,
        )
        try:
            result = subprocess.run(command, capture_output=True, text=True, check=False)
        except FileNotFoundError as error:
            raise MotionError(
                "ffmpeg is not installed. Install it with `brew install ffmpeg`."
            ) from error
        if result.returncode != 0:
            raise MotionError(f"ffmpeg could not render {output.name}: {result.stderr.strip()}")
