import json
from collections import Counter
from pathlib import Path

import pytest

from reelforge.modules.steps import read_script, take_of
from reelforge.modules.workflows import (
    AwaitingReviewError,
    Workflow,
    approve,
    redone_from,
    regenerate_scene,
    run_workflow,
    start_over,
    template,
)
from tests.modules.workflows.builders import (
    QUIET,
    critic_loop,
    looped,
    needs_ffmpeg,
    outputs,
    reviewed,
    run_pipeline,
)
from tests.modules.workflows.fakes import SCENES, TOPIC, Models, Writer, fakes
from tests.modules.workflows.test_frame_loop import Studio, frame, run


def rerun(job: Path, workflow: Workflow, name: str) -> None:
    start_over(job, redone_from(workflow, name))


@pytest.mark.parametrize(
    ("start", "redone"),
    [
        ("script", ["script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble"]),
        ("keyframes", ["keyframes", "depth", "motion", "assemble"]),
        ("voice", ["voice", "subtitles", "motion", "assemble"]),
        ("assemble", ["assemble"]),
    ],
)
def test_a_rerun_takes_the_step_and_everything_after_it(start: str, redone: list[str]) -> None:
    assert sorted(redone_from(template(), start)) == sorted(redone)


@pytest.mark.parametrize("start", ["script", "critic"])
def test_a_loop_is_rerun_whole(start: str) -> None:
    assert redone_from(Workflow.model_validate(looped()), start) == ["script", "critic"]


@needs_ffmpeg
def test_a_rerun_from_a_middle_step_keeps_the_steps_before_it(tmp_path: Path) -> None:
    run_pipeline(TOPIC, tmp_path, fakes(Models()))
    before = outputs(tmp_path)
    rerun(tmp_path, template(), "voice")
    assert not (tmp_path / "assemble").exists()
    models = Models()

    run_pipeline(TOPIC, tmp_path, fakes(models))

    assert models.calls == Counter(voice=SCENES, transcriber=SCENES, motion=SCENES)
    after = outputs(tmp_path)
    assert after.keys() == before.keys()
    kept = ("script/", "keyframes/", "depth/")
    assert all(after[name] == before[name] for name in before if name.startswith(kept))


def test_pictures_drawn_again_get_new_seeds_in_every_round(tmp_path: Path) -> None:
    workflow = Workflow.model_validate(critic_loop())
    run(Studio(), tmp_path)
    regenerate_scene(tmp_path, 4)
    run(Studio(), tmp_path)
    rerun(tmp_path, workflow, "frame-critic")
    studio = Studio()

    run(studio, tmp_path)

    first = [(scene, 100_043 if scene == 4 else 100_042) for scene in range(1, 7)]
    assert studio.drawn[:6] == studio.judged[:6] == first
    assert json.loads((tmp_path / "frame-critic" / "answer.json").read_text())["frames"][0][
        "seed"
    ] == int(frame(tmp_path, 1).split(b":")[1])


def test_a_stopped_rerun_keeps_its_seeds_and_the_frames_it_finished(tmp_path: Path) -> None:
    run(Studio(), tmp_path)
    rerun(tmp_path, Workflow.model_validate(critic_loop()), "keyframes")
    stopped = Studio(stop_drawing_at=4)
    with pytest.raises(KeyboardInterrupt):
        run(stopped, tmp_path)
    resumed = Studio()

    run(resumed, tmp_path)

    assert take_of(tmp_path, "keyframes") == 1
    assert (stopped.drawn + resumed.drawn)[:6] == [(scene, 100_042) for scene in range(1, 7)]


def test_an_edited_scene_survives_a_rerun_below_the_script(tmp_path: Path) -> None:
    run(Studio(), tmp_path)
    regenerate_scene(tmp_path, 2, "place 2. A dark reef")
    rerun(tmp_path, Workflow.model_validate(critic_loop()), "keyframes")

    run(Studio(), tmp_path)

    assert read_script(tmp_path / "script").scenes[1].image_prompt == "place 2. A dark reef"


def test_a_critic_loop_starts_again_from_round_one(tmp_path: Path) -> None:
    workflow = Workflow.model_validate(looped())
    first = Writer([5, 9])
    run_workflow(workflow, tmp_path, {**fakes(Models()), "ollama": first.make}, QUIET)
    rerun(tmp_path, workflow, "critic")
    again = Writer([8])

    run_workflow(workflow, tmp_path, {**fakes(Models()), "ollama": again.make}, QUIET)

    assert (again.drafts, again.critiques) == (1, 1)


def test_a_review_is_asked_again_only_when_it_is_redone(tmp_path: Path) -> None:
    workflow = reviewed()
    providers = fakes(Models())
    with pytest.raises(AwaitingReviewError):
        run_workflow(workflow, tmp_path, providers, QUIET)
    approve(tmp_path)
    run_workflow(workflow, tmp_path, providers, QUIET)

    rerun(tmp_path, workflow, "critic")
    run_workflow(workflow, tmp_path, providers, QUIET)

    rerun(tmp_path, workflow, "script")
    with pytest.raises(AwaitingReviewError):
        run_workflow(workflow, tmp_path, providers, QUIET)
