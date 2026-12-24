import json
import shutil
import subprocess
from pathlib import Path

import pytest

from reelforge.modules.providers.domain.media import ClipRequest
from reelforge.modules.providers.errors import MotionError
from reelforge.modules.providers.infra.local.ltx_engine import LtxEngine, Shot
from reelforge.modules.providers.infra.local.ltx_video import (
    MAX_FRAMES,
    LtxVideoProvider,
    ScenePrompts,
    fit_command,
    render_frames,
)


class FakeEngine(LtxEngine):
    def __init__(self) -> None:
        super().__init__()
        self.encoded: list[list[str]] = []
        self.shots: list[Shot] = []

    def encode(self, prompts: list[str]) -> None:
        self.encoded.append(prompts)

    def animate(self, shot: Shot) -> None:
        self.shots.append(shot)
        source = f"testsrc2=s={shot.width}x{shot.height}:r={shot.fps}"
        command = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", source]
        frames = ["-frames:v", str(shot.frames), str(shot.output)]
        subprocess.run([*command, *frames], check=True)


@pytest.mark.parametrize(
    ("seconds", "frames"),
    [(0.2, 9), (1.0, 25), (2.0, 49), (4.0, 97), (7.4, 185), (7.6, 185), (20.0, MAX_FRAMES)],
)
def test_render_frames_cover_the_scene_in_steps_of_8_plus_1(seconds: float, frames: int) -> None:
    assert render_frames(seconds) == frames
    assert (frames - 1) % 8 == 0


def video_scenes(*numbers: int) -> ScenePrompts:
    prompts = {f"scene-{number:02d}": f"prompt {number}" for number in numbers}
    return lambda _: prompts


def a_clip(job_dir: Path, number: int, seconds: float) -> ClipRequest:
    name = f"scene-{number:02d}"
    keyframe = job_dir / "keyframes" / f"{name}.png"
    output = job_dir / f"{name}.tmp.mp4"
    return ClipRequest(keyframe, job_dir / "depth.png", "push_in", seconds, output)


def test_fit_command_fills_the_scene_at_30_fps() -> None:
    command = fit_command(
        Path("clip.mp4"),
        97,
        ClipRequest(Path("k.png"), Path("d.png"), "push_in", 6.0, Path("out.tmp.mp4")),
        ffmpeg="/opt/ffmpeg",
    )

    assert command[0] == "/opt/ffmpeg"
    assert command[command.index("-frames:v") + 1] == "180"
    graph = command[command.index("-vf") + 1]
    assert graph.startswith("setpts=1.484536*PTS,fps=30,")
    assert "tpad=stop=-1:stop_mode=clone" in graph
    assert command[-3:] == ["-f", "mp4", "out.tmp.mp4"]


def test_fit_command_never_slows_a_clip_down_more_than_half() -> None:
    graph = fit_command(
        Path("c.mp4"), 97, ClipRequest(Path("k.png"), Path("d.png"), "push_in", 20.0, Path("o.mp4"))
    )
    assert "setpts=1.500000*PTS" in " ".join(graph)


def test_render_refuses_a_scene_not_marked_video_before_loading_a_model(job_dir: Path) -> None:
    engine = FakeEngine()
    provider = LtxVideoProvider(video_scenes(1), engine)

    with pytest.raises(MotionError, match="scene-03 is not marked 'video'"):
        provider.render(a_clip(job_dir, 3, 2.0))

    assert engine.encoded == []


needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg")


@needs_ffmpeg
def test_the_prompts_of_all_scenes_are_encoded_once(job_dir: Path) -> None:
    engine = FakeEngine()
    provider = LtxVideoProvider(video_scenes(2, 4), engine)

    provider.render(a_clip(job_dir, 2, 1.0))
    provider.render(a_clip(job_dir, 4, 0.5))

    assert engine.encoded == [["prompt 2", "prompt 4"]]
    assert [shot.prompt for shot in engine.shots] == ["prompt 2", "prompt 4"]
    assert [shot.image.name for shot in engine.shots] == ["scene-02.png", "scene-04.png"]
    assert [shot.frames for shot in engine.shots] == [25, 17]


@needs_ffmpeg
def test_the_clip_is_vertical_and_as_long_as_the_scene(job_dir: Path) -> None:
    clip = a_clip(job_dir, 1, 3.5)
    output = clip.output

    LtxVideoProvider(video_scenes(1), FakeEngine()).render(clip)

    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v",
            "-count_frames",
            "-of",
            "json",
            "-show_entries",
            "stream=width,height,nb_read_frames,r_frame_rate",
            str(output),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    stream = json.loads(probe.stdout)["streams"][0]
    assert (stream["width"], stream["height"]) == (1080, 1920)
    assert stream["r_frame_rate"] == "30/1"
    assert int(stream["nb_read_frames"]) == 105
