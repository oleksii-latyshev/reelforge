from pathlib import Path
from typing import Any

import pytest

from reelforge.modules.providers import MotionError, MotionProvider
from reelforge.modules.steps import DepthRequest, MotionRequest, run_depth, run_motion
from reelforge.modules.steps.domain.layout import motion_path
from reelforge.modules.steps.domain.script import Scene, Script
from tests.modules.steps.builders import write_job_script, write_wav
from tests.modules.steps.fakes import FakeDepth, FakeMotion


def render_motion(root: Path, provider: MotionProvider, **options: Any) -> list[Path]:
    request = MotionRequest(
        root / "script",
        root / "keyframes",
        root / "depth",
        root / "voice",
        root / "motion",
        provider,
        **options,
    )
    return run_motion(request)


def depth_request(root: Path, provider: FakeDepth) -> DepthRequest:
    return DepthRequest(root / "script", root / "keyframes", root / "depth", provider)


def test_depth_writes_one_map_per_keyframe(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    for number in range(1, 7):
        path = tmp_path / "keyframes" / f"scene-{number:02d}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(f"png {number}".encode())
    provider = FakeDepth()

    paths = run_depth(depth_request(tmp_path, provider))

    assert [p.relative_to(tmp_path).as_posix() for p in paths] == [
        f"depth/scene-{n:02d}.png" for n in range(1, 7)
    ]
    assert paths[1].read_bytes() == b"depth of png 2"
    assert not list((tmp_path / "depth").glob("*tmp*"))


def test_depth_keeps_finished_maps_when_a_scene_fails(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    (tmp_path / "keyframes").mkdir()
    for number in range(1, 7):
        (tmp_path / "keyframes" / f"scene-{number:02d}.png").write_bytes(b"png")
    provider = FakeDepth(fail_on=2)

    with pytest.raises(RuntimeError, match="out of memory"):
        run_depth(depth_request(tmp_path, provider))

    assert [p.name for p in (tmp_path / "depth").iterdir()] == ["scene-01.png"]


def test_motion_takes_each_clip_length_from_the_voice(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    lengths = [4.5, 5.25, 6.0, 3.75, 5.0, 4.0]
    for number, seconds in enumerate(lengths, start=1):
        write_wav(tmp_path / "voice" / f"scene-{number:02d}.wav", seconds)
    provider = FakeMotion()

    paths = render_motion(tmp_path, provider)

    assert [call[3] for call in provider.calls] == lengths
    assert [p.relative_to(tmp_path).as_posix() for p in paths] == [
        f"motion/scene-{n:02d}.mp4" for n in range(1, 7)
    ]
    keyframe, depth_map, _, _, output = provider.calls[2]
    assert keyframe == tmp_path / "keyframes" / "scene-03.png"
    assert depth_map == tmp_path / "depth" / "scene-03.png"
    assert output.name == "scene-03.tmp.mp4"
    assert not output.exists()
    assert paths[2].read_bytes() == b"mp4"


def test_motion_alternates_push_ins_and_pans(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    provider = FakeMotion()

    render_motion(tmp_path, provider, seconds=[1.0] * 6)

    assert [call[2] for call in provider.calls] == [
        "push_in",
        "pan_right",
        "push_in",
        "pan_left",
        "push_in",
        "pan_right",
    ]


def test_motion_needs_the_voice_first(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    write_wav(tmp_path / "voice" / "scene-01.wav", 1.0)

    with pytest.raises(MotionError, match="scene-02.wav is missing"):
        render_motion(tmp_path, FakeMotion())


def test_motion_needs_one_length_per_scene(tmp_path: Path) -> None:
    write_job_script(tmp_path)

    with pytest.raises(MotionError, match="5 clip lengths for 6 scenes"):
        render_motion(tmp_path, FakeMotion(), seconds=[1.0] * 5)


def test_motion_refuses_video_scenes_unless_video_is_enabled(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    path = tmp_path / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    script.scenes[3] = Scene(narration="n", image_prompt="p", motion="video")
    path.write_text(script.model_dump_json(), encoding="utf-8")
    provider = FakeMotion()

    with pytest.raises(MotionError, match="Scene 4 asks for motion 'video'"):
        render_motion(tmp_path, provider, seconds=[1.0] * 6)

    assert provider.calls == []


def test_motion_renders_video_scenes_with_the_video_provider(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    path = tmp_path / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    script.scenes[1] = Scene(narration="n", image_prompt="p", motion="video")
    path.write_text(script.model_dump_json(), encoding="utf-8")
    parallax, video = FakeMotion(), FakeMotion()

    render_motion(tmp_path, parallax, seconds=[1.0, 2.5, 1.0, 1.0, 1.0, 1.0], video=video)

    assert [call[4].name for call in video.calls] == ["scene-02.tmp.mp4"]
    assert video.calls[0][3] == 2.5
    assert len(parallax.calls) == 5


def test_a_resumed_step_never_calls_the_video_provider_for_finished_clips(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    path = tmp_path / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    script.scenes[1] = Scene(narration="n", image_prompt="p", motion="video")
    path.write_text(script.model_dump_json(), encoding="utf-8")
    for number in (1, 2):
        motion_path(tmp_path / "motion", number).parent.mkdir(parents=True, exist_ok=True)
        motion_path(tmp_path / "motion", number).write_bytes(b"done")
    parallax, video = FakeMotion(), FakeMotion()

    render_motion(tmp_path, parallax, seconds=[1.0] * 6, video=video)

    assert video.calls == []
    assert [call[4].name for call in parallax.calls] == [
        f"scene-{n:02d}.tmp.mp4" for n in range(3, 7)
    ]
    assert motion_path(tmp_path / "motion", 2).read_bytes() == b"done"


def test_motion_names_the_voice_folder_when_a_wav_is_missing(tmp_path: Path) -> None:
    write_job_script(tmp_path)
    write_wav(tmp_path / "narration" / "scene-01.wav", 1.0)

    with pytest.raises(MotionError, match=r"scene-02.wav is missing from narration/"):
        run_motion(
            MotionRequest(
                tmp_path / "script",
                tmp_path / "keyframes",
                tmp_path / "depth",
                tmp_path / "narration",
                tmp_path / "motion",
                FakeMotion(),
            )
        )
