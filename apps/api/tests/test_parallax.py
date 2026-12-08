import math
import shutil
import subprocess
from pathlib import Path

import pytest

from reelforge.providers.local.parallax import (
    ParallaxProvider,
    build_command,
    frame_count,
    window,
)
from reelforge.providers.motion import CameraMove, MotionError

KEYFRAME = Path("keyframes/scene-01.png")
DEPTH = Path("depth/scene-01.png")
OUTPUT = Path("motion/scene-01.tmp.mp4")


def option(command: list[str], name: str) -> str:
    return command[command.index(name) + 1]


def graph(move: CameraMove = "push_in", seconds: float = 4.0) -> str:
    return option(build_command(KEYFRAME, DEPTH, move, seconds, OUTPUT), "-filter_complex")


def test_frame_count_never_cuts_the_voice_short() -> None:
    assert frame_count(4.0) == 120
    assert frame_count(4.01) == 121
    # 0.1 × 3 is 0.30000000000000004 in floating point, not a 10th frame.
    assert frame_count(0.1 * 3) == 9


@pytest.mark.parametrize("seconds", [0.0, -1.0])
def test_frame_count_rejects_empty_clips(seconds: float) -> None:
    with pytest.raises(ValueError, match="positive length"):
        frame_count(seconds)


def test_command_reads_keyframe_and_depth_and_writes_an_mp4() -> None:
    command = build_command(KEYFRAME, DEPTH, "push_in", 4.0, OUTPUT, ffmpeg="/opt/ffmpeg")
    assert command[0] == "/opt/ffmpeg"
    inputs = [command[i + 1] for i, part in enumerate(command) if part == "-i"]
    assert inputs == [str(KEYFRAME), str(DEPTH)]
    assert option(command, "-frames:v") == "120"
    assert option(command, "-c:v") == "libx264"
    # The step renders to a temporary name, so the format cannot come from the extension.
    assert command[-3:] == ["-f", "mp4", str(OUTPUT)]


def test_command_upscales_to_the_output_size() -> None:
    command = build_command(KEYFRAME, DEPTH, "pan_left", 2.0, OUTPUT, width=540, height=960, fps=24)
    filters = option(command, "-filter_complex")
    assert "[0:v]scale=540:960:flags=lanczos" in filters
    assert "[1:v]format=gray,scale=540:960" in filters
    assert option(command, "-frames:v") == "48"
    assert option(command, "-r") == "24"


def test_parallax_grows_over_the_clip_from_no_shift() -> None:
    filters = graph(seconds=4.0)
    # 120 frames: the ramp reaches full strength on the last one, frame 119.
    assert filters.count("eq=contrast='(1-cos(PI*n/119))/2':eval=frame,lut=c0='val+1'") == 2
    assert "[image][xmap][ymap]displace=edge=smear" in filters


def test_push_in_spreads_near_pixels_from_the_centre() -> None:
    filters = graph("push_in")
    assert "[dx]geq=lum='128-43*p(X,Y)/255*(X-W/2)/(W/2)'" in filters
    assert "[dy]geq=lum='128-43*p(X,Y)/255*(Y-H/2)/(W/2)'" in filters
    assert "W/(1+0.12*(1-cos(PI*on/119))/2)" in filters


@pytest.mark.parametrize(("move", "sign"), [("pan_right", "+"), ("pan_left", "-")])
def test_pans_shift_near_pixels_sideways_only(move: CameraMove, sign: str) -> None:
    filters = graph(move)
    assert f"[dx]geq=lum='128{sign}43*p(X,Y)/255'" in filters
    assert "[dy]geq=lum='128'" in filters


def test_pans_travel_in_opposite_directions_and_stay_inside_the_frame() -> None:
    def left_edge(move: CameraMove, on: int) -> float:
        # ffmpeg's expression syntax for these corners is also valid Python.
        expression = window(move, shift=43, frames=101)["x0"]
        return float(eval(expression, {"W": 1080, "PI": math.pi, "cos": math.cos, "on": on}))

    assert left_edge("pan_right", 0) == pytest.approx(0)
    assert left_edge("pan_right", 100) == pytest.approx(1080 - 1080 / 1.15 - 43)
    assert left_edge("pan_left", 0) == pytest.approx(1080 - 1080 / 1.15)
    assert left_edge("pan_left", 100) == pytest.approx(43)


def test_missing_ffmpeg_is_reported(tmp_path: Path) -> None:
    provider = ParallaxProvider(ffmpeg=str(tmp_path / "no-ffmpeg"))
    with pytest.raises(MotionError, match="brew install ffmpeg"):
        provider.render(KEYFRAME, DEPTH, "push_in", 1.0, tmp_path / "clip.mp4")


def test_ffmpeg_errors_are_reported(tmp_path: Path) -> None:
    if shutil.which("ffmpeg") is None:
        pytest.skip("ffmpeg is not installed")
    with pytest.raises(MotionError, match="could not render clip.mp4"):
        ParallaxProvider().render(
            tmp_path / "missing.png",
            tmp_path / "missing.png",
            "push_in",
            1.0,
            tmp_path / "clip.mp4",
        )


@pytest.mark.parametrize("move", ["push_in", "pan_right"])
def test_renders_a_clip_of_the_requested_size_and_length(tmp_path: Path, move: CameraMove) -> None:
    ffmpeg, ffprobe = shutil.which("ffmpeg"), shutil.which("ffprobe")
    if ffmpeg is None or ffprobe is None:
        pytest.skip("ffmpeg is not installed")
    keyframe, depth = tmp_path / "keyframe.png", tmp_path / "depth.png"
    for source, path in [("testsrc2=s=72x128", keyframe), ("gradients=s=72x128", depth)]:
        subprocess.run(
            [ffmpeg, "-loglevel", "error", "-f", "lavfi", "-i", source, "-frames:v", "1", path],
            check=True,
        )
    clip = tmp_path / "clip.tmp.mp4"
    ParallaxProvider(width=108, height=192).render(keyframe, depth, move, 0.5, clip)
    probe = subprocess.run(
        [ffprobe, "-v", "error", "-select_streams", "v", "-count_frames",
         "-show_entries", "stream=width,height,nb_read_frames", "-of", "csv=p=0", clip],
        capture_output=True, text=True, check=True,
    )  # fmt: skip
    assert probe.stdout.strip() == "108,192,15"
