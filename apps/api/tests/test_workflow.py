"""The workflow model, the scheduler and the input-hash cache, with the fakes of `test_pipeline`."""

import hashlib
import json
from collections import Counter
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from test_pipeline import SCENES, TOPIC, FakeImages, Models, fakes

from reelforge.pipeline.script import read_script, write_script
from reelforge.workflow.engine import Providers, digest, job_workflow, plan, run_workflow
from reelforge.workflow.model import Workflow, WorkflowError, order, template, with_params
from reelforge.workflow.nodes import NODE_TYPES


def drawing(*keyframes: str, params: dict[str, Any] | None = None) -> Workflow:
    """Topic → script → one keyframes node per id: no ffmpeg needed."""
    nodes: list[dict[str, Any]] = [
        {"id": "topic", "type": "topic", "params": {"text": TOPIC}},
        {"id": "script", "type": "script"},
    ]
    nodes += [{"id": id, "type": "keyframes", "params": params or {}} for id in keyframes]
    edges = [{"from": "topic.topic", "to": "script.topic"}]
    edges += [{"from": "script.script", "to": f"{id}.script"} for id in keyframes]
    return Workflow.model_validate({"name": "Drawing", "nodes": nodes, "edges": edges})


def counting(models: Models) -> tuple[Providers, Counter[str]]:
    """The fakes, counting how often each provider is created (one creation is one load)."""
    created: Counter[str] = Counter()

    def make(name: str, factory: Any) -> Any:
        def create() -> Any:
            created[name] += 1
            return factory()

        return create

    return {name: make(name, factory) for name, factory in fakes(models).items()}, created


def test_the_template_is_the_seven_steps_after_the_topic() -> None:
    assert [node.id for node in order(template())] == [
        "topic", "script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble",
    ]  # fmt: skip


def graph(nodes: list[dict[str, Any]], edges: list[dict[str, Any]]) -> dict[str, Any]:
    return {"name": "Test", "nodes": nodes, "edges": edges}


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (
            graph([{"id": "a", "type": "nope"}], []),
            "Node 'a' has the unknown type 'nope'",
        ),
        (
            graph([{"id": "a", "type": "topic"}, {"id": "a", "type": "topic"}], []),
            "Two nodes have the id 'a'",
        ),
        (
            graph(
                [{"id": "t", "type": "topic"}, {"id": "u", "type": "topic"},
                 {"id": "s", "type": "script"}],
                [{"from": "t.topic", "to": "s.topic"}, {"from": "u.topic", "to": "s.topic"}],
            ),
            "Input s.topic has two edges into it",
        ),
        (
            graph([{"id": "s", "type": "script"}], []),
            "Input s.topic (Topic) is not connected",
        ),
        (
            graph(
                [{"id": "t", "type": "topic"}, {"id": "s", "type": "script"}],
                [{"from": "t.topic", "to": "s.script"}],
            ),
            "node 's' (script) has no input 'script'; its inputs: topic.",
        ),
        (
            graph(
                [{"id": "s", "type": "script"}, {"id": "d", "type": "depth"},
                 {"id": "k", "type": "keyframes"}],
                [{"from": "s.script", "to": "k.script"}, {"from": "k.images", "to": "d.images"},
                 {"from": "s.script", "to": "d.script"}, {"from": "s.script", "to": "s.topic"}],
            ),
            "joins Script to Topic",
        ),
    ],
)  # fmt: skip
def test_an_invalid_graph_says_what_is_wrong(data: dict[str, Any], message: str) -> None:
    with pytest.raises(ValueError, match=message.replace("(", r"\(").replace(")", r"\)")):
        Workflow.model_validate(data)


@pytest.fixture
def revise(monkeypatch: pytest.MonkeyPatch) -> None:
    """A test-only node type that takes a Script and gives one, so loops can be drawn.

    No built-in type can close a loop yet; the Agent node of a later stage will.
    """
    kind = replace(NODE_TYPES["script"], inputs={"draft": "Script"})
    monkeypatch.setitem(NODE_TYPES, "revise", kind)


def revising(*edges: dict[str, Any]) -> dict[str, Any]:
    return graph(
        [{"id": "t", "type": "topic", "params": {"text": TOPIC}}, {"id": "s", "type": "script"},
         {"id": "a", "type": "revise"}, {"id": "b", "type": "revise"}],
        [{"from": "t.topic", "to": "s.topic"}, *edges],
    )  # fmt: skip


@pytest.mark.usefixtures("revise")
def test_a_loop_needs_a_round_limit_and_cannot_run_yet(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="loop among the nodes a, b; give the edge back"):
        Workflow.model_validate(
            revising({"from": "a.script", "to": "b.draft"}, {"from": "b.script", "to": "a.draft"})
        )
    with pytest.raises(ValueError, match="a.script → b.draft has max_rounds but does not lead"):
        Workflow.model_validate(
            revising(
                {"from": "s.script", "to": "a.draft"},
                {"from": "s.script", "to": "b.draft"},
                {"from": "a.script", "to": "b.draft", "max_rounds": 2},
            )
        )

    loop = Workflow.model_validate(
        revising(
            {"from": "s.script", "to": "a.draft"},
            {"from": "a.script", "to": "b.draft"},
            {"from": "b.script", "to": "a.draft", "max_rounds": 3},
        )
    )

    assert [node.id for node in order(loop)] == ["t", "s", "a", "b"]
    with pytest.raises(WorkflowError, match="loops cannot run yet"):
        run_workflow(loop, tmp_path, fakes(Models()), lambda line: None)


def test_a_cloud_provider_needs_its_key(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(WorkflowError, match="needs ELEVENLABS_API_KEY, which is not set"):
        with_params(template(), "voice", provider="elevenlabs")

    monkeypatch.setenv("ELEVENLABS_API_KEY", "test-key")
    voice = with_params(template(), "voice", provider="elevenlabs").node("voice")
    assert voice.params == {"provider": "elevenlabs"}


def test_nodes_of_one_type_write_their_own_folders_and_share_one_load(tmp_path: Path) -> None:
    models = Models()
    providers, created = counting(models)

    run_workflow(drawing("first", "second"), tmp_path, providers, lambda line: None)

    for folder in ("first", "second"):
        assert len(list((tmp_path / folder).glob("scene-*.png"))) == SCENES
    assert created == Counter(ollama=1, mflux=1)
    assert models.calls["image"] == 2 * SCENES
    assert models.loaded == set()


def test_a_finished_workflow_is_all_cache_hits(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)
    providers, created = counting(Models())

    run_workflow(drawing("keyframes"), tmp_path, providers, lambda line: None)

    assert created == Counter()
    assert plan(drawing("keyframes"), tmp_path) == {
        "topic": True,
        "script": True,
        "keyframes": True,
    }


def test_a_changed_param_redoes_that_node_and_nothing_upstream(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FAL_KEY", "test-key")
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)
    models = Models()
    providers, created = counting(models)
    providers = {**providers, "fal-flux": lambda: FakeImages(models)}
    cloud = drawing("keyframes", params={"provider": "fal-flux"})

    assert plan(cloud, tmp_path) == {"topic": True, "script": True, "keyframes": False}
    run_workflow(cloud, tmp_path, providers, lambda line: None)

    assert created == Counter()  # neither the LLM nor mflux
    assert models.calls["image"] == SCENES  # every scene again: the provider changed


def test_an_unset_text_leaves_the_cache_key_of_finished_jobs(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)

    keys = {
        name: step["key"]
        for name, step in json.loads((tmp_path / "metrics.json").read_text())["steps"].items()
    }

    # The key as it was before `instructions` and `style` existed.
    topic = hashlib.sha256((tmp_path / "topic" / "topic.txt").read_bytes()).hexdigest()
    before = {"type": "script", "params": {"provider": "ollama"}}
    assert keys["script"] == digest({**before, "inputs": {"topic": digest({"topic.txt": topic})}})
    blank = drawing("keyframes", params={"style": "  "})
    assert all(plan(blank, tmp_path).values())


def test_a_style_redraws_the_keyframes_and_keeps_the_script(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)
    models = Models()

    run_workflow(
        drawing("keyframes", params={"style": "ink"}), tmp_path, fakes(models), lambda line: None
    )

    assert models.calls == Counter(images=1, image=SCENES)


def test_instructions_rewrite_the_script(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)
    told = with_params(drawing("keyframes"), "script", instructions="Use a pirate.")

    assert plan(told, tmp_path) == {"topic": True, "script": False, "keyframes": False}


def critiqued(params: dict[str, Any] | None = None) -> Workflow:
    """Topic → script → critic."""
    data = drawing().model_dump(mode="json", by_alias=True)
    data["nodes"].append({"id": "critic", "type": "agent", "params": params or {}})
    data["edges"].append({"from": "script.script", "to": "critic.script"})
    return Workflow.model_validate(data)


def test_the_critic_shares_the_writers_load_and_writes_its_answer(tmp_path: Path) -> None:
    models = Models()
    providers, created = counting(models)

    run_workflow(critiqued(), tmp_path, providers, lambda line: None)

    answer = json.loads((tmp_path / "critic" / "answer.json").read_text())
    assert answer == {
        "score": 7,
        "weakest_scene": 2,
        "notes": "Scene 2 needs a fact.",
        "pass_score": 8,
        "passed": False,
    }
    assert created == Counter(ollama=1)
    assert models.loaded == set()


def test_a_pass_score_asks_the_critic_again_and_keeps_the_script(tmp_path: Path) -> None:
    run_workflow(critiqued(), tmp_path, fakes(Models()), lambda line: None)

    assert all(plan(critiqued({"instructions": " "}), tmp_path).values())
    stricter = plan(critiqued({"pass_score": 9}), tmp_path)
    assert stricter == {"topic": True, "script": True, "critic": False}


def test_a_text_that_is_too_long_is_refused() -> None:
    with pytest.raises(WorkflowError, match="style: String should have at most 200 characters"):
        with_params(template(), "keyframes", style="x" * 201)


def test_an_edited_scene_is_redrawn_alone(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)
    script = read_script(tmp_path / "script")
    script.scenes[1].image_prompt = "a lit reef at night"
    write_script(script, tmp_path / "script")
    models = Models()

    run_workflow(drawing("keyframes"), tmp_path, fakes(models), lambda line: None)

    assert models.calls == Counter(images=1, image=1)


def test_a_new_topic_redoes_everything(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)
    models = Models()
    other = with_params(drawing("keyframes"), "topic", text="Why the sky is blue")

    run_workflow(other, tmp_path, fakes(models), lambda line: None)

    assert models.calls["llm"] == 1
    assert models.calls["image"] == SCENES


def test_a_job_folder_from_before_the_engine_is_adopted(tmp_path: Path) -> None:
    run_workflow(drawing("keyframes"), tmp_path, fakes(Models()), lambda line: None)
    # What a job looked like before Stage 10: no topic node, no workflow.json, no cache keys.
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

    run_workflow(drawing("keyframes"), tmp_path, fakes(models), lambda line: None)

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
