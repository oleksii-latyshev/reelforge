import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from reelforge.providers.local.comfyui import ComfyUI
from reelforge.providers.local.ltx_video import (
    LtxVideoProvider,
    fit_command,
    render_frames,
    workflow,
)
from reelforge.providers.motion import MotionError


class FakeServer(ComfyUI):
    """Answers like ComfyUI after a successful render, from the recorded history."""

    def __init__(self, outputs: dict[str, Any], clip: bytes = b"mp4") -> None:
        self.outputs = outputs
        self.clip = clip
        self.graphs: list[dict[str, Any]] = []
        self.started = 0
        self.stopped = 0

    def ensure_started(self) -> None:
        self.started += 1

    def upload(self, image: Path) -> str:
        return image.name

    def run(self, graph: dict[str, Any]) -> dict[str, Any]:
        self.graphs.append(graph)
        return self.outputs

    def download(self, file: dict[str, str]) -> bytes:
        return self.clip

    def stop(self) -> None:
        self.stopped += 1


def recorded_outputs(recorded: Any) -> dict[str, Any]:
    history = recorded("comfyui", "history")
    outputs: dict[str, Any] = history["6f1d2c1e-4b8a-4f63-9d0e-2a9c51e0b7aa"]["outputs"]
    return outputs


@pytest.mark.parametrize(
    ("seconds", "frames"), [(0.2, 9), (1.0, 25), (2.0, 49), (3.5, 89), (4.0, 97), (9.0, 97)]
)
def test_render_frames_are_8n_plus_1_and_capped(seconds: float, frames: int) -> None:
    assert render_frames(seconds) == frames
    assert (frames - 1) % 8 == 0


def test_workflow_links_only_nodes_it_defines() -> None:
    graph = workflow("scene-01.png", "slow push-in", 97, "reelforge/clip")

    for node in graph.values():
        for value in node["inputs"].values():
            if isinstance(value, list):
                assert value[0] in graph
    inputs = graph["image_to_video"]["inputs"]
    assert (inputs["width"] % 32, inputs["height"] % 32, inputs["length"]) == (0, 0, 97)
    assert graph["keyframe"]["inputs"]["image"] == "scene-01.png"
    assert graph["positive"]["inputs"]["text"] == "slow push-in"
    assert graph["save"]["inputs"]["format"] == "mp4"
    json.dumps(graph)  # Sent as JSON.


def test_fit_command_fills_the_scene_at_30_fps() -> None:
    command = fit_command(Path("clip.mp4"), 97, 6.0, Path("out.tmp.mp4"), ffmpeg="/opt/ffmpeg")

    assert command[0] == "/opt/ffmpeg"
    assert command[command.index("-frames:v") + 1] == "180"
    graph = command[command.index("-vf") + 1]
    assert graph.startswith("setpts=1.484536*PTS,fps=30,")  # 6 s × 24 fps / 97 frames
    assert "tpad=stop=-1:stop_mode=clone" in graph
    assert command[-3:] == ["-f", "mp4", "out.tmp.mp4"]


def test_fit_command_never_slows_a_clip_down_more_than_half() -> None:
    graph = fit_command(Path("c.mp4"), 97, 20.0, Path("o.mp4"))
    assert "setpts=1.500000*PTS" in " ".join(graph)


def test_render_starts_the_server_and_writes_the_fitted_clip(
    tmp_path: Path, recorded: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    server = FakeServer(recorded_outputs(recorded))
    commands: list[list[str]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        commands.append(command)
        Path(command[-1]).write_bytes(Path(command[command.index("-i") + 1]).read_bytes())
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(subprocess, "run", run)
    provider = LtxVideoProvider(server)
    output = tmp_path / "scene-02.tmp.mp4"

    provider.render(tmp_path / "scene-02.png", tmp_path / "depth.png", "pan_right", 3.0, output)
    provider.unload()

    assert server.started == 1
    assert server.stopped == 1
    assert "pan to the right" in server.graphs[0]["positive"]["inputs"]["text"]
    assert server.graphs[0]["image_to_video"]["inputs"]["length"] == 73
    assert output.read_bytes() == b"mp4"
    assert commands[0][commands[0].index("-frames:v") + 1] == "90"


def test_render_reports_a_run_without_a_clip(tmp_path: Path) -> None:
    provider = LtxVideoProvider(FakeServer({}))

    with pytest.raises(MotionError, match="without saving a clip"):
        provider.render(tmp_path / "k.png", tmp_path / "d.png", "push_in", 2.0, tmp_path / "o")


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg")
def test_fitted_clip_is_vertical_and_as_long_as_the_scene(tmp_path: Path, recorded: Any) -> None:
    # A 49-frame 480×832 clip at 24 fps stands in for LTX-Video's output.
    clip = tmp_path / "clip.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "lavfi",
         "-i", "testsrc2=s=480x832:r=24", "-frames:v", "49", str(clip)],
        check=True,
    )  # fmt: skip
    provider = LtxVideoProvider(FakeServer(recorded_outputs(recorded), clip.read_bytes()))
    output = tmp_path / "scene-01.tmp.mp4"

    provider.render(tmp_path / "k.png", tmp_path / "d.png", "push_in", 3.5, output)

    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v", "-count_frames", "-of", "json",
         "-show_entries", "stream=width,height,nb_read_frames,r_frame_rate", str(output)],
        capture_output=True, text=True, check=True,
    )  # fmt: skip
    stream = json.loads(probe.stdout)["streams"][0]
    assert (stream["width"], stream["height"]) == (1080, 1920)
    assert stream["r_frame_rate"] == "30/1"
    assert int(stream["nb_read_frames"]) == 105
