"""The critic loop: validation, rounds, the round kept, the cache and resume, with a fake LLM."""

import json
from pathlib import Path
from typing import Any

import pytest

from reelforge.core import connect
from reelforge.modules.jobs import SqliteJobStore, steps_of
from reelforge.pipeline.job import regenerate_scene
from reelforge.pipeline.script import read_script
from reelforge.worker import run_next
from reelforge.workflow.check import check_workflow
from reelforge.workflow.engine import plan, run_workflow
from reelforge.workflow.loop import read_state
from reelforge.workflow.model import Draft, Workflow, WorkflowError, loops, parse
from tests.test_pipeline import NARRATION, SCENES, TOPIC


class Writer:
    """One fake Qwen3 for the writer and the critic: the critic gives `scores` in order."""

    def __init__(self, scores: list[int], fail_at_critic: int | None = None) -> None:
        self.scores = list(scores)
        self.fail_at_critic = fail_at_critic
        self.drafts = 0
        self.critiques = 0
        self.created = 0
        self.prompts: list[str] = []
        self.systems: list[str] = []

    def make(self) -> "Writer":
        self.created += 1
        return self

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        if "score" in schema["properties"]:
            self.critiques += 1
            if self.critiques == self.fail_at_critic:
                raise KeyboardInterrupt  # the worker is stopped mid-round
            score = self.scores.pop(0)
            return json.dumps({"score": score, "weakest_scene": 2, "notes": f"Notes {score}."})
        self.drafts += 1
        self.prompts.append(prompt)
        self.systems.append(system)
        scene = {"narration": NARRATION, "image_prompt": "a coral reef"}
        character = f"an orange octopus, draft {self.drafts}"
        return json.dumps({"character": character, "style": "flat", "scenes": [scene] * SCENES})

    def unload(self) -> None:
        pass


def looped(max_rounds: int = 3, critic: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "name": "Explainer with critic",
        "nodes": [
            {"id": "topic", "type": "topic", "params": {"text": TOPIC}},
            {"id": "script", "type": "script", "params": {"instructions": "Use a pirate."}},
            {"id": "critic", "type": "agent", "params": critic or {}},
        ],
        "edges": [
            {"from": "topic.topic", "to": "script.topic"},
            {"from": "script.script", "to": "critic.script"},
            {"from": "critic.notes", "to": "script.notes", "max_rounds": max_rounds},
        ],
    }


def run(fake: Writer, job: Path, max_rounds: int = 3, **critic: Any) -> None:
    workflow = Workflow.model_validate(looped(max_rounds, critic))
    run_workflow(workflow, job, {"ollama": fake.make}, lambda line: None)


def test_a_critic_loop_is_valid_and_its_checks_have_no_problem() -> None:
    workflow = Workflow.model_validate(looped())

    assert [(loop.writer, loop.critic, loop.max_rounds) for loop in loops(workflow)] == [
        ("script", "critic", 3)
    ]
    assert check_workflow(Draft.model_validate(looped())).problems == []


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (
            {"max_rounds": None},
            "Input script.notes takes only a loop back from a critic; give the edge",
        ),
        (
            {"to": "script.topic"},
            "joins Notes to Topic",
        ),
    ],
)
def test_the_edge_back_must_be_a_loop_into_the_notes(change: dict[str, Any], message: str) -> None:
    data = looped()
    data["edges"][2] |= change
    with pytest.raises(WorkflowError, match=message):
        parse(json.dumps(data))


def test_max_rounds_only_goes_into_a_loop_input() -> None:
    data = looped()
    data["edges"][1]["max_rounds"] = 2
    with pytest.raises(WorkflowError, match="critic.script is not a loop input"):
        parse(json.dumps(data))


def test_a_loop_goes_back_to_the_script_its_critic_reads() -> None:
    data = looped()
    data["nodes"].append({"id": "script-2", "type": "script"})
    data["edges"] += [{"from": "topic.topic", "to": "script-2.topic"}]
    data["edges"][2]["to"] = "script-2.notes"
    with pytest.raises(WorkflowError, match="goes from a critic's notes back to the script"):
        parse(json.dumps(data))


def test_the_loop_ends_when_a_round_passes(tmp_path: Path) -> None:
    fake = Writer([6, 9])

    run(fake, tmp_path)

    state = read_state(tmp_path / "critic")
    assert state is not None
    assert (state.scores, state.ended, state.kept) == ([6, 9], "passed", 2)
    assert read_script(tmp_path / "script").character == "an orange octopus, draft 2"
    assert fake.created == 1  # writer and critic share one load across the rounds
    # From round 2 the writer gets its script and the notes; the rules hold every round.
    assert "Your previous script" not in fake.prompts[0]
    assert "draft 1" in fake.prompts[1]
    assert "scored it 6 of 10 and wrote:\nNotes 6." in fake.prompts[1]
    assert all(system.endswith("Use a pirate.") for system in fake.systems)


def test_at_the_limit_the_best_round_is_kept(tmp_path: Path) -> None:
    run(Writer([6, 7, 5]), tmp_path)

    state = read_state(tmp_path / "critic")
    assert state is not None
    assert (state.scores, state.ended, state.kept) == ([6, 7, 5], "limit", 2)
    assert read_script(tmp_path / "script").character == "an orange octopus, draft 2"
    answer = json.loads((tmp_path / "critic" / "answer.json").read_text())
    assert (answer["score"], answer["passed"]) == (7, False)
    steps = json.loads((tmp_path / "metrics.json").read_text())["steps"]
    assert steps["script"]["status"] == steps["critic"]["status"] == "done"


def test_a_tie_keeps_the_later_round(tmp_path: Path) -> None:
    run(Writer([7, 7]), tmp_path, max_rounds=2)

    state = read_state(tmp_path / "critic")
    assert state is not None and state.kept == 2


def test_a_finished_loop_is_a_cache_hit(tmp_path: Path) -> None:
    run(Writer([6, 9]), tmp_path)
    again = Writer([])

    run(again, tmp_path)

    assert (again.created, again.drafts, again.critiques) == (0, 0, 0)
    assert all(plan(Workflow.model_validate(looped()), tmp_path).values())


def test_a_job_stopped_in_round_two_resumes_at_round_two(tmp_path: Path) -> None:
    with pytest.raises(KeyboardInterrupt):
        run(Writer([6, 9], fail_at_critic=2), tmp_path)
    first = (tmp_path / "critic" / "rounds" / "01.json").read_text()
    assert not plan(Workflow.model_validate(looped()), tmp_path)["script"]

    resumed = Writer([8])
    run(resumed, tmp_path)

    assert (resumed.drafts, resumed.critiques) == (1, 1)  # round 2 only
    assert "scored it 6 of 10" in resumed.prompts[0]
    assert (tmp_path / "critic" / "rounds" / "01.json").read_text() == first
    state = read_state(tmp_path / "critic")
    assert state is not None and (state.scores, state.ended) == ([6, 8], "passed")


def test_a_changed_param_runs_the_loop_again(tmp_path: Path) -> None:
    run(Writer([6, 9]), tmp_path)
    stricter = Writer([9, 10])

    run(stricter, tmp_path, pass_score=10)

    assert (stricter.drafts, stricter.critiques) == (2, 2)
    assert not (tmp_path / "critic" / "rounds" / "03.json").exists()


def test_the_worker_stores_the_rounds_of_the_loop(tmp_path: Path) -> None:
    store = SqliteJobStore(lambda: connect(tmp_path / "reelforge.db"))
    job_id = store.create(TOPIC, "{}", Workflow.model_validate(looped()))
    fake = Writer([6, 9])

    assert run_next(store, tmp_path, {"ollama": fake.make})

    steps = {step.id: step for step in steps_of(store.node_runs(job_id))}
    assert [(steps[name].status, steps[name].round) for name in ("script", "critic")] == [
        ("done", 2),
        ("done", 2),
    ]
    stored = store.find(job_id)
    assert stored is not None
    assert stored.record.status == "done"


def test_a_regenerated_scene_keeps_the_loop_and_the_edited_script(tmp_path: Path) -> None:
    run(Writer([6, 9]), tmp_path)

    deleted = regenerate_scene(tmp_path, 2, "a reef at night")

    assert deleted == []  # the critic's answer and rounds stay
    again = Writer([])
    run(again, tmp_path)
    assert again.created == 0
    assert read_script(tmp_path / "script").scenes[1].image_prompt == "a reef at night"
