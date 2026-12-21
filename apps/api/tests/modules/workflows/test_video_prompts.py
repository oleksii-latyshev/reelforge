from pathlib import Path

from reelforge.modules.steps import Script
from reelforge.modules.workflows.infra.video_prompts import scene_prompts


def mark_video(job_dir: Path, *numbers: int) -> None:
    path = job_dir / "script" / "script.json"
    script = Script.model_validate_json(path.read_text("utf-8"))
    for number in numbers:
        script.scenes[number - 1].motion = "video"
    path.write_text(script.model_dump_json(), encoding="utf-8")


def test_scene_prompts_describe_each_video_scene_and_its_move(job_dir: Path) -> None:
    mark_video(job_dir, 2, 4)

    prompts = scene_prompts(job_dir)

    assert list(prompts) == ["scene-02", "scene-04"]
    assert prompts["scene-02"].startswith("a reef. soft 3D illustration, warm light.")
    assert "a small orange cartoon octopus keeps the same look" in prompts["scene-02"]
    assert "pan to the right" in prompts["scene-02"]
    assert "pan to the left" in prompts["scene-04"]
