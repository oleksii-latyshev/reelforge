import wave
from pathlib import Path
from typing import Any

import pytest

from reelforge.pipeline import depth, motion
from reelforge.pipeline.script import Scene, Script
from reelforge.providers.motion import CameraMove, MotionError, MotionProvider


def write_script(job_dir: Path, scenes: int = 6) -> None:
    script = Script(
        topic="Why octopuses have three hearts",
        character="a small orange cartoon octopus",
        style="soft 3D illustration, warm light",
        scenes=[Scene(narration="Three hearts.", image_prompt="a reef")] * scenes,
    )
    path = job_dir / "script" / "script.json"
    path.parent.mkdir(parents=True)
    path.write_text(script.model_dump_json(), encoding="utf-8")


def run_motion(root: Path, provider: MotionProvider, **options: Any) -> list[Path]:
    return motion.run(
        root / "script", root / "keyframes", root / "depth", root / "voice", root / "motion",
        provider, **options,
    )  # fmt: skip


def write_wav(path: Path, seconds: float, rate: int = 24000) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(rate)
        audio.writeframes(b"\0\0" * round(seconds * rate))


class FakeDepth:
    def __init__(self, fail_on: int | None = None) -> None:
        self.images: list[bytes] = []
        self.fail_on = fail_on

    def estimate(self, image: bytes) -> bytes:
        self.images.append(image)
        if len(self.images) == self.fail_on:
            raise RuntimeError("MPS out of memory")
        return b"depth of " + image

    def unload(self) -> None:
        pass


class FakeMotion:
    def __init__(self) -> None:
        self.calls: list[tuple[Path, Path, CameraMove, float, Path]] = []

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        self.calls.append((keyframe, depth, move, seconds, output))
        output.write_bytes(b"mp4")


def test_depth_writes_one_map_per_keyframe(tmp_path: Path) -> None:
    write_script(tmp_path)
    for number in range(1, 7):
        path = tmp_path / "keyframes" / f"scene-{number:02d}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(f"png {number}".encode())
    provider = FakeDepth()

    paths = depth.run(tmp_path / "script", tmp_path / "keyframes", tmp_path / "depth", provider)

    assert [p.relative_to(tmp_path).as_posix() for p in paths] == [
        f"depth/scene-{n:02d}.png" for n in range(1, 7)
    ]
    assert paths[1].read_bytes() == b"depth of png 2"
    assert not list((tmp_path / "depth").glob("*tmp*"))


def test_depth_keeps_finished_maps_when_a_scene_fails(tmp_path: Path) -> None:
    write_script(tmp_path)
    (tmp_path / "keyframes").mkdir()
    for number in range(1, 7):
        (tmp_path / "keyframes" / f"scene-{number:02d}.png").write_bytes(b"png")
    provider = FakeDepth(fail_on=2)

    with pytest.raises(RuntimeError, match="out of memory"):
        depth.run(tmp_path / "script", tmp_path / "keyframes", tmp_path / "depth", provider)

    assert [p.name for p in (tmp_path / "depth").iterdir()] == ["scene-01.png"]


def test_motion_takes_each_clip_length_from_the_voice(tmp_path: Path) -> None:
    write_script(tmp_path)
    lengths = [4.5, 5.25, 6.0, 3.75, 5.0, 4.0]
    for number, seconds in enumerate(lengths, start=1):
        write_wav(tmp_path / "voice" / f"scene-{number:02d}.wav", seconds)
    provider = FakeMotion()

    paths = run_motion(tmp_path, provider)

    assert [call[3] for call in provider.calls] == lengths
    assert [p.relative_to(tmp_path).as_posix() for p in paths] == [
        f"motion/scene-{n:02d}.mp4" for n in range(1, 7)
    ]
    keyframe, depth_map, _, _, output = provider.calls[2]
    assert keyframe == tmp_path / "keyframes" / "scene-03.png"
    assert depth_map == tmp_path / "depth" / "scene-03.png"
    # Rendered under a temporary name, then renamed.
    assert output.name == "scene-03.tmp.mp4"
    assert not output.exists()
    assert paths[2].read_bytes() == b"mp4"


def test_motion_alternates_push_ins_and_pans(tmp_path: Path) -> None:
    write_script(tmp_path)
    provider = FakeMotion()

    run_motion(tmp_path, provider, seconds=[1.0] * 6)

    assert [call[2] for call in provider.calls] == [
        "push_in", "pan_right", "push_in", "pan_left", "push_in", "pan_right",
    ]  # fmt: skip


def test_motion_needs_the_voice_first(tmp_path: Path) -> None:
    write_script(tmp_path)
    write_wav(tmp_path / "voice" / "scene-01.wav", 1.0)

    with pytest.raises(MotionError, match="scene-02.wav is missing"):
        run_motion(tmp_path, FakeMotion())


def test_motion_needs_one_length_per_scene(tmp_path: Path) -> None:
    write_script(tmp_path)

    with pytest.raises(MotionError, match="5 clip lengths for 6 scenes"):
        run_motion(tmp_path, FakeMotion(), seconds=[1.0] * 5)


def test_motion_refuses_video_scenes_unless_video_is_enabled(tmp_path: Path) -> None:
    write_script(tmp_path)
    path = tmp_path / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    script.scenes[3] = Scene(narration="n", image_prompt="p", motion="video")
    path.write_text(script.model_dump_json(), encoding="utf-8")
    provider = FakeMotion()

    with pytest.raises(MotionError, match="Scene 4 asks for motion 'video'"):
        run_motion(tmp_path, provider, seconds=[1.0] * 6)

    assert provider.calls == []


def test_motion_renders_video_scenes_with_the_video_provider(tmp_path: Path) -> None:
    write_script(tmp_path)
    path = tmp_path / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    script.scenes[1] = Scene(narration="n", image_prompt="p", motion="video")
    path.write_text(script.model_dump_json(), encoding="utf-8")
    parallax, video = FakeMotion(), FakeMotion()

    run_motion(tmp_path, parallax, seconds=[1.0, 2.5, 1.0, 1.0, 1.0, 1.0], video=video)

    assert [call[4].name for call in video.calls] == ["scene-02.tmp.mp4"]
    assert video.calls[0][3] == 2.5
    assert len(parallax.calls) == 5


def test_a_resumed_step_never_calls_the_video_provider_for_finished_clips(tmp_path: Path) -> None:
    write_script(tmp_path)
    path = tmp_path / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    script.scenes[1] = Scene(narration="n", image_prompt="p", motion="video")
    path.write_text(script.model_dump_json(), encoding="utf-8")
    for number in (1, 2):
        motion.motion_path(tmp_path / "motion", number).parent.mkdir(parents=True, exist_ok=True)
        motion.motion_path(tmp_path / "motion", number).write_bytes(b"done")
    parallax, video = FakeMotion(), FakeMotion()

    run_motion(tmp_path, parallax, seconds=[1.0] * 6, video=video)

    # LTX-Video starts ComfyUI on its first render, so a finished video clip loads no model.
    assert video.calls == []
    assert [call[4].name for call in parallax.calls] == [
        f"scene-{n:02d}.tmp.mp4" for n in range(3, 7)
    ]
    assert motion.motion_path(tmp_path / "motion", 2).read_bytes() == b"done"


def test_motion_names_the_voice_folder_when_a_wav_is_missing(tmp_path: Path) -> None:
    write_script(tmp_path)
    write_wav(tmp_path / "narration" / "scene-01.wav", 1.0)

    with pytest.raises(MotionError, match=r"scene-02.wav is missing from narration/"):
        motion.run(
            tmp_path / "script", tmp_path / "keyframes", tmp_path / "depth",
            tmp_path / "narration", tmp_path / "motion", FakeMotion(),
        )  # fmt: skip
