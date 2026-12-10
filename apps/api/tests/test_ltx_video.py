import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from reelforge.pipeline.script import Script
from reelforge.providers.local.comfyui import ComfyUI
from reelforge.providers.local.ltx_video import (
    LtxVideoProvider,
    encode_workflow,
    fit_command,
    render_frames,
    scene_prompts,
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


def mark_video(job_dir: Path, *numbers: int) -> None:
    path = job_dir / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    for number in numbers:
        script.scenes[number - 1].motion = "video"
    path.write_text(script.model_dump_json(), encoding="utf-8")


def keyframe(job_dir: Path, number: int) -> Path:
    return job_dir / "keyframes" / f"scene-{number:02d}.png"


def links_resolve(graph: dict[str, Any]) -> bool:
    links = [v for node in graph.values() for v in node["inputs"].values() if isinstance(v, list)]
    json.dumps(graph)  # Sent as JSON.
    return all(link[0] in graph for link in links)


def test_workflow_reads_saved_prompts_and_never_loads_the_text_encoder() -> None:
    graph = workflow("scene-01.png", "scene-01", 97, "reelforge/clip")

    assert links_resolve(graph)
    assert "CLIPLoader" not in {node["class_type"] for node in graph.values()}
    assert graph["positive"]["inputs"]["conditioning_name"] == "scene-01_00001_.safetensors"
    assert graph["negative"]["inputs"]["conditioning_name"] == "negative_00001_.safetensors"
    inputs = graph["image_to_video"]["inputs"]
    assert (inputs["width"] % 32, inputs["height"] % 32, inputs["length"]) == (0, 0, 97)
    assert graph["keyframe"]["inputs"]["image"] == "scene-01.png"
    assert graph["save"]["inputs"]["format"] == "mp4"


def test_scene_prompts_describe_each_video_scene_and_its_move(job_dir: Path) -> None:
    mark_video(job_dir, 2, 4)

    prompts = scene_prompts(job_dir)

    assert list(prompts) == ["scene-02", "scene-04"]
    assert prompts["scene-02"].startswith("a reef. soft 3D illustration, warm light.")
    assert "a small orange cartoon octopus keeps the same look" in prompts["scene-02"]
    assert "pan to the right" in prompts["scene-02"]  # Scene 2's move.
    assert "pan to the left" in prompts["scene-04"]


def test_encode_workflow_saves_every_prompt_the_render_reads() -> None:
    graph = encode_workflow({"scene-02": "a reef", "scene-04": "a cave"})

    assert links_resolve(graph)
    saved = sorted(
        node["inputs"]["filename_prefix"]
        for node in graph.values()
        if node["class_type"] == "SaveConditioning"
    )
    assert saved == [f"conditioning/{name}" for name in ("negative", "scene-02", "scene-04")]
    assert graph["encode_scene-04"]["inputs"]["text"] == "a cave"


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
    job_dir: Path, recorded: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    mark_video(job_dir, 2, 4)
    server = FakeServer(recorded_outputs(recorded))
    commands: list[list[str]] = []

    def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        commands.append(command)
        Path(command[-1]).write_bytes(Path(command[command.index("-i") + 1]).read_bytes())
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(subprocess, "run", run)
    provider = LtxVideoProvider(server)
    output = job_dir / "scene-02.tmp.mp4"

    provider.render(keyframe(job_dir, 2), job_dir / "depth.png", "pan_right", 3.0, output)
    provider.render(keyframe(job_dir, 4), job_dir / "depth.png", "pan_left", 2.0, output)
    provider.unload()

    # Restarted once after encoding, so the text encoder's leftovers leave memory.
    assert server.started == 3
    assert server.stopped == 2
    # The prompts are encoded once, before the first clip.
    assert [("text_encoder" in graph) for graph in server.graphs] == [True, False, False]
    assert set(server.graphs[0]) >= {"encode_scene-02", "encode_scene-04", "encode_negative"}
    assert server.graphs[1]["positive"]["inputs"]["conditioning_name"].startswith("scene-02")
    assert server.graphs[1]["image_to_video"]["inputs"]["length"] == 73
    assert output.read_bytes() == b"mp4"
    assert commands[0][commands[0].index("-frames:v") + 1] == "90"


def test_render_reports_a_run_without_a_clip(job_dir: Path) -> None:
    mark_video(job_dir, 1)
    provider = LtxVideoProvider(FakeServer({}))

    with pytest.raises(MotionError, match="without saving a clip"):
        provider.render(keyframe(job_dir, 1), job_dir / "d.png", "push_in", 2.0, job_dir / "o")


def test_render_refuses_a_scene_not_marked_video(job_dir: Path) -> None:
    mark_video(job_dir, 1)
    provider = LtxVideoProvider(FakeServer({}))

    with pytest.raises(MotionError, match="scene-03 is not marked 'video'"):
        provider.render(keyframe(job_dir, 3), job_dir / "d.png", "push_in", 2.0, job_dir / "o")


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg")
def test_fitted_clip_is_vertical_and_as_long_as_the_scene(job_dir: Path, recorded: Any) -> None:
    mark_video(job_dir, 1)
    tmp_path = job_dir
    # A 49-frame 480×832 clip at 24 fps stands in for LTX-Video's output.
    clip = tmp_path / "clip.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "lavfi",
         "-i", "testsrc2=s=480x832:r=24", "-frames:v", "49", str(clip)],
        check=True,
    )  # fmt: skip
    provider = LtxVideoProvider(FakeServer(recorded_outputs(recorded), clip.read_bytes()))
    output = tmp_path / "scene-01.tmp.mp4"

    provider.render(keyframe(job_dir, 1), tmp_path / "d.png", "push_in", 3.5, output)

    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v", "-count_frames", "-of", "json",
         "-show_entries", "stream=width,height,nb_read_frames,r_frame_rate", str(output)],
        capture_output=True, text=True, check=True,
    )  # fmt: skip
    stream = json.loads(probe.stdout)["streams"][0]
    assert (stream["width"], stream["height"]) == (1080, 1920)
    assert stream["r_frame_rate"] == "30/1"
    assert int(stream["nb_read_frames"]) == 105
