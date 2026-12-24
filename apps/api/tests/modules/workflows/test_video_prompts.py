from pathlib import Path

from reelforge.modules.steps import Script
from reelforge.modules.workflows.infra.video_prompts import scene_prompts


def mark_video(job_dir: Path, *numbers: int) -> None:
    path = job_dir / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    for number in numbers:
        script.scenes[number - 1].motion = "video"
    path.write_text(script.model_dump_json(), encoding="utf-8")


def test_only_video_scenes_get_a_prompt_with_the_style_and_the_character(job_dir: Path) -> None:
    mark_video(job_dir, 2, 4)

    prompts = scene_prompts(job_dir)

    assert list(prompts) == ["scene-02", "scene-04"]
    assert prompts["scene-02"].startswith("soft 3D illustration, warm light. a small orange")


def test_the_action_of_the_picture_is_left_out_so_the_clip_has_one_calm_action(
    job_dir: Path,
) -> None:
    mark_video(job_dir, 2)

    prompt = scene_prompts(job_dir)["scene-02"]

    assert "a reef" not in prompt
    assert "one small, slow movement" in prompt
