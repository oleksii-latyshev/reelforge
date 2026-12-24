import hashlib
import json
from collections import Counter
from collections.abc import Callable
from pathlib import Path

from reelforge.modules.steps import read_script, write_script
from reelforge.modules.workflows import Workflow, job_workflow, plan, run_workflow, with_params
from reelforge.modules.workflows.infra.hashing import digest
from tests.modules.workflows.builders import QUIET, counting, critiqued, drawing
from tests.modules.workflows.fakes import SCENES, FakeImages, Models, fakes


def test_nodes_of_one_type_write_their_own_folders_and_share_one_load(tmp_path: Path) -> None:
    models = Models()
    providers, created = counting(models)

    run_workflow(drawing("first", "second"), tmp_path, providers, QUIET)

    for folder in ("first", "second"):
        assert len(list((tmp_path / folder).glob("scene-*.png"))) == SCENES
    assert created == Counter(ollama=1, **{"flux2-klein": 1})
    assert models.calls["image"] == 2 * (SCENES + 1)
    assert models.loaded == set()


def test_a_finished_workflow_is_all_cache_hits(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)
    providers, created = counting(Models())

    run_workflow(drawing("keyframes"), tmp_path, providers, QUIET)

    assert created == Counter()
    assert plan(drawing("keyframes"), tmp_path) == {
        "topic": True,
        "script": True,
        "keyframes": True,
    }


def test_a_changed_param_redoes_that_node_and_nothing_upstream(
    tmp_path: Path, provider_keys: Callable[..., None]
) -> None:
    provider_keys("FAL_KEY")
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)
    models = Models()
    providers, created = counting(models)
    providers = {**providers, "fal-flux": lambda: FakeImages(models)}
    cloud = drawing("keyframes", params={"provider": "fal-flux"})

    assert plan(cloud, tmp_path) == {"topic": True, "script": True, "keyframes": False}
    run_workflow(cloud, tmp_path, providers, QUIET)

    assert created == Counter()
    assert models.calls["image"] == SCENES


def test_an_unset_text_leaves_the_cache_key_of_finished_jobs(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)

    keys = {
        name: step["key"]
        for name, step in json.loads((tmp_path / "metrics.json").read_text())["steps"].items()
    }

    topic = hashlib.sha256((tmp_path / "topic" / "topic.txt").read_bytes()).hexdigest()
    before = {"type": "script", "params": {"provider": "ollama"}}
    assert keys["script"] == digest({**before, "inputs": {"topic": digest({"topic.txt": topic})}})
    blank = drawing("keyframes", params={"style": "  "})
    assert all(plan(blank, tmp_path).values())


def test_a_style_redraws_the_keyframes_and_keeps_the_script(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)
    models = Models()

    run_workflow(drawing("keyframes", params={"style": "ink"}), tmp_path, fakes(models), QUIET)

    assert models.calls == Counter(images=2, image=SCENES + 1)


def test_instructions_rewrite_the_script(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)
    told = with_params(drawing("keyframes"), "script", instructions="Use a pirate.")

    assert plan(told, tmp_path) == {"topic": True, "script": False, "keyframes": False}


def test_the_critic_shares_the_writers_load_and_writes_its_answer(tmp_path: Path) -> None:
    models = Models()
    providers, created = counting(models)

    run_workflow(critiqued(), tmp_path, providers, QUIET)

    answer = json.loads((tmp_path / "critic" / "answer.json").read_text())
    assert answer == {
        "score": 7,
        "weakest_scene": 2,
        "problems": [
            {"scene": 2, "text": "says something that is wrong"},
            {"scene": 2, "text": "does not help to explain the topic"},
            {"scene": 2, "text": "repeats an earlier scene"},
        ],
        "notes": "Scene 2 needs a fact.",
        "pass_score": 8,
        "passed": False,
    }
    assert created == Counter(ollama=1)
    assert models.loaded == set()


def test_a_pass_score_asks_the_critic_again_and_keeps_the_script(tmp_path: Path) -> None:
    run_workflow(critiqued(), tmp_path, fakes(Models()), QUIET)

    assert all(plan(critiqued({"instructions": " "}), tmp_path).values())
    stricter = plan(critiqued({"pass_score": 9}), tmp_path)
    assert stricter == {"topic": True, "script": True, "critic": False}


def test_an_edited_scene_is_redrawn_alone(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)
    script = read_script(tmp_path / "script")
    script.scenes[1].image_prompt = "a lit reef at night"
    write_script(script, tmp_path / "script")
    models = Models()

    run_workflow(drawing("keyframes"), tmp_path, fakes(models), QUIET)

    assert models.calls == Counter(images=1, image=1)


def test_a_new_topic_redoes_everything(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)
    models = Models()
    other = with_params(drawing("keyframes"), "topic", text="Why the sky is blue")

    run_workflow(other, tmp_path, fakes(models), QUIET)

    assert models.calls["llm"] == 1
    assert models.calls["image"] == SCENES


def test_a_job_folder_from_before_the_engine_is_adopted(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), QUIET)
    metrics = json.loads((tmp_path / "metrics.json").read_text())
    metrics["steps"] = {
        name: {key: step[key] for key in ("status", "seconds", "peak_bytes")}
        for name, step in metrics["steps"].items()
        if name != "topic"
    }
    (tmp_path / "metrics.json").write_text(json.dumps(metrics))
    (tmp_path / "workflow.json").unlink()
    for path in (tmp_path / "topic").iterdir():
        path.unlink()
    (tmp_path / "topic").rmdir()
    models = Models()

    run_workflow(drawing("keyframes"), tmp_path, fakes(models), QUIET)

    assert models.calls == Counter()
    adopted = json.loads((tmp_path / "metrics.json").read_text())["steps"]["keyframes"]
    assert len(adopted["scene_keys"]) == SCENES


def test_notes_redo_nothing_and_a_job_from_before_them_is_still_finished(tmp_path: Path) -> None:
    workflow = drawing("keyframes")
    run_workflow(workflow, tmp_path, fakes(Models()))
    path = tmp_path / "workflow.json"
    before = json.loads(path.read_text())
    del before["notes"]
    path.write_text(json.dumps(before))
    old = job_workflow(tmp_path)
    note = {"id": "note-1", "text": "Try another style", "position": {"x": 0, "y": 400}}
    noted = Workflow.model_validate({**before, "notes": [note]})

    providers, created = counting(Models())
    for again in (old, noted):
        assert all(plan(again, tmp_path).values())
        run_workflow(again, tmp_path, providers)

    assert created == {}
    assert job_workflow(tmp_path).notes[0].text == "Try another style"
