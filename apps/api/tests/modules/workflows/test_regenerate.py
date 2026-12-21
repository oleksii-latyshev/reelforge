from collections import Counter
from pathlib import Path

import pytest

from reelforge.modules.steps import read_script, write_script
from reelforge.modules.workflows import JobError, regenerate_scene
from tests.modules.workflows.builders import needs_ffmpeg, outputs, run_pipeline
from tests.modules.workflows.fakes import SCENES, TOPIC, Models, fakes

pytestmark = needs_ffmpeg


def test_regenerating_a_scene_redoes_only_that_scene_and_the_video(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    before = outputs(tmp_path)

    deleted = regenerate_scene(tmp_path, 3)

    assert sorted(p.relative_to(tmp_path).as_posix() for p in deleted) == [
        "assemble/final.mp4",
        "depth/scene-03.png",
        "keyframes/scene-03.png",
        "motion/scene-03.mp4",
        "subtitles/scene-03.json",
        "voice/scene-03.wav",
    ]
    models = Models()
    run_pipeline(TOPIC, tmp_path, fakes(models))

    assert models.calls == Counter(image=1, images=1, depth=1, voice=1, transcriber=1, motion=1)
    after = outputs(tmp_path)
    assert after.keys() == before.keys()
    untouched = [
        name
        for name in before
        if "scene-03" not in name and "final" not in name and "script" not in name
    ]
    assert all(after[name] == before[name] for name in untouched)
    assert [scene.seed for scene in read_script(tmp_path / "script").scenes] == [
        42,
        42,
        43,
        42,
        42,
        42,
    ]


def seeds_and_prompts(job_dir: Path) -> list[tuple[int, str]]:
    return [(scene.seed, scene.image_prompt) for scene in read_script(job_dir / "script").scenes]


def test_regenerating_with_a_new_prompt_keeps_the_seed(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    before = seeds_and_prompts(tmp_path)

    regenerate_scene(tmp_path, 2, "  a lit reef at night  ")

    after = seeds_and_prompts(tmp_path)
    assert after[1] == (before[1][0], "a lit reef at night")
    assert after[:1] + after[2:] == before[:1] + before[2:]


@pytest.mark.parametrize("prompt", [None, "", "  ", "same"])
def test_regenerating_without_a_new_prompt_draws_a_new_variant(
    tmp_path: Path, prompt: str | None
) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    script = read_script(tmp_path / "script")
    script.scenes[1].image_prompt = "same"
    write_script(script, tmp_path / "script")
    before = seeds_and_prompts(tmp_path)

    regenerate_scene(tmp_path, 2, prompt if prompt != "same" else " same ")

    after = seeds_and_prompts(tmp_path)
    assert after[1] == (before[1][0] + 1, "same")
    assert after[:1] + after[2:] == before[:1] + before[2:]


def test_regenerating_a_scene_that_does_not_exist_is_refused(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))

    with pytest.raises(JobError, match="scenes 1 to 6"):
        regenerate_scene(tmp_path, SCENES + 1)
