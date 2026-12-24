import json
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

import pytest

from reelforge.modules.jobs.domain import nodes_after_script
from reelforge.modules.providers import ImageRequest
from reelforge.modules.workflows import (
    Draft,
    Workflow,
    check_workflow,
    plan,
    regenerate_scene,
    run_workflow,
)
from reelforge.modules.workflows.infra.frame_rounds import FrameLoopState, read_state
from tests.modules.steps.builders import draft_scenes
from tests.modules.workflows.builders import QUIET, critic_loop
from tests.modules.workflows.fakes import NARRATION, SCENES, FakeLLM, Models


class Studio:
    def __init__(
        self,
        weak: dict[int, list[float]] | None = None,
        *,
        stop_drawing_at: int | None = None,
        stop_judging_at: int | None = None,
    ) -> None:
        self.models = Models()
        self.weak = weak or {}
        self.stop_drawing_at = stop_drawing_at
        self.stop_judging_at = stop_judging_at
        self.drawn: list[tuple[int, int]] = []
        self.judged: list[tuple[int, int]] = []

    def providers(self) -> dict[str, Any]:
        return {
            "ollama": lambda: NumberedScenes(self.models),
            "flux2-klein": lambda: Painter(self),
            "qwen3-vl": lambda: Judge(self),
        }


class NumberedScenes(FakeLLM):
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        self.models.load("llm")
        scenes = draft_scenes(NARRATION, "a coral reef", SCENES)
        for number, scene in enumerate(scenes, start=1):
            scene["image_prompt"] = f"place {number}"
        return json.dumps({"character": "an octopus", "style": "flat", "scenes": scenes})


class Painter:
    def __init__(self, studio: Studio) -> None:
        self.studio = studio
        studio.models.load("images")

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        for request in requests:
            if request.reference is None:
                yield b"character"
                continue
            if len(self.studio.drawn) == self.studio.stop_drawing_at:
                raise KeyboardInterrupt
            scene = int(request.prompt.split("place ")[1].split(".")[0])
            self.studio.drawn.append((scene, request.seed))
            yield f"{scene}:{request.seed}".encode()

    def unload(self) -> None:
        self.studio.models.unload("images")


class Judge:
    def __init__(self, studio: Studio) -> None:
        self.studio = studio
        studio.models.load("vision")

    def chance_of_yes(self, question: str, images: Sequence[bytes]) -> float:
        if "anatomy" not in question:
            return 0.9
        if len(self.studio.judged) == self.studio.stop_judging_at:
            raise KeyboardInterrupt
        scene, seed = (int(part) for part in images[0].split(b":"))
        self.studio.judged.append((scene, seed))
        doubts = self.studio.weak.get(scene, [])
        drawing = seed // 1000
        return doubts[drawing] if drawing < len(doubts) else 0.1

    def unload(self) -> None:
        self.studio.models.unload("vision")


FIRST = [(scene, 42) for scene in range(1, 7)]


def run(studio: Studio, job: Path, max_rounds: int = 3) -> FrameLoopState:
    workflow = Workflow.model_validate(critic_loop(max_rounds))
    run_workflow(workflow, job, studio.providers(), QUIET)
    state = read_state(job / "frame-critic")
    assert state is not None
    return state


def frame(job: Path, scene: int) -> bytes:
    return (job / "keyframes" / f"scene-{scene:02d}.png").read_bytes()


def answer(job: Path) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((job / "frame-critic" / "answer.json").read_text())
    return data


def test_frames_that_pass_are_drawn_and_judged_once(tmp_path: Path) -> None:
    studio = Studio()

    state = run(studio, tmp_path)

    assert (studio.drawn, studio.judged) == (FIRST, FIRST)
    assert state.ended
    assert answer(tmp_path)["passed"] is True
    assert studio.models.most_at_once == 1


def test_only_the_failed_scenes_are_drawn_again(tmp_path: Path) -> None:
    studio = Studio({2: [0.9], 5: [0.8, 0.7]})

    run(studio, tmp_path)

    again = [(2, 1042), (5, 1042), (5, 2042)]
    assert studio.drawn == studio.judged == FIRST + again
    assert (frame(tmp_path, 2), frame(tmp_path, 5)) == (b"2:1042", b"5:2042")
    assert [item["round"] for item in answer(tmp_path)["frames"]] == [1, 2, 1, 1, 3, 1]
    assert studio.models.most_at_once == 1


def test_the_round_limit_keeps_the_best_drawing(tmp_path: Path) -> None:
    studio = Studio({3: [0.9, 0.6, 0.8]})

    run(studio, tmp_path)

    assert [seed for scene, seed in studio.drawn if scene == 3] == [42, 1042, 2042]
    assert frame(tmp_path, 3) == b"3:1042"
    kept = answer(tmp_path)
    assert kept["passed"] is False
    assert (kept["frames"][2]["round"], kept["frames"][2]["passed"]) == (2, False)


def test_a_finished_loop_loads_no_model(tmp_path: Path) -> None:
    run(Studio({2: [0.9]}), tmp_path)
    again = Studio()

    run(again, tmp_path)

    assert again.models.calls.total() == 0
    assert all(plan(Workflow.model_validate(critic_loop()), tmp_path).values())


@pytest.mark.parametrize(
    "stops",
    [
        {"stop_drawing_at": 4},
        {"stop_judging_at": 3},
        {"stop_drawing_at": 7},
        {"stop_judging_at": 7},
        {"stop_judging_at": 6},
    ],
)
def test_a_stopped_loop_repeats_no_finished_work(tmp_path: Path, stops: dict[str, int]) -> None:
    weak = {2: [0.9], 5: [0.8, 0.7]}
    stopped = Studio(weak, **stops)
    with pytest.raises(KeyboardInterrupt):
        run(stopped, tmp_path)
    resumed = Studio(weak)

    run(resumed, tmp_path)

    expected = sorted([*FIRST, (2, 1042), (5, 1042), (5, 2042)])
    assert sorted(stopped.drawn + resumed.drawn) == expected
    assert sorted(stopped.judged + resumed.judged) == expected
    assert (frame(tmp_path, 2), frame(tmp_path, 5)) == (b"2:1042", b"5:2042")


def test_a_regenerated_scene_is_judged_alone(tmp_path: Path) -> None:
    run(Studio({2: [0.9]}), tmp_path)
    regenerate_scene(tmp_path, 4)
    studio = Studio({4: [0.9]})

    run(studio, tmp_path)

    assert studio.drawn == studio.judged == [(4, 43), (4, 1043)]
    assert (frame(tmp_path, 2), frame(tmp_path, 4)) == (b"2:1042", b"4:1043")


def test_more_rounds_continue_with_the_weak_scenes(tmp_path: Path) -> None:
    run(Studio({3: [0.8, 0.9]}), tmp_path, max_rounds=2)
    assert frame(tmp_path, 3) == b"3:42"
    studio = Studio()

    run(studio, tmp_path, max_rounds=3)

    assert studio.drawn == studio.judged == [(3, 2042)]
    assert frame(tmp_path, 3) == b"3:2042"


def test_a_critic_without_a_loop_only_reports(tmp_path: Path) -> None:
    data = critic_loop()
    data["edges"].pop()
    studio = Studio({2: [0.9]})

    run_workflow(Workflow.model_validate(data), tmp_path, studio.providers(), QUIET)

    assert studio.drawn == FIRST
    assert [item["passed"] for item in answer(tmp_path)["frames"]].count(False) == 1


def test_a_redrawn_scene_runs_the_frame_critic_again() -> None:
    assert nodes_after_script(Workflow.model_validate(critic_loop())) == [
        "keyframes",
        "frame-critic",
    ]


@pytest.mark.parametrize(
    ("node", "port", "message"),
    [
        ("frame-critic", "images", "Connect the critic's images input to this keyframes"),
        ("frame-critic", "script", "the critic must read the same script as keyframes"),
    ],
)
def test_the_critic_reads_the_frames_and_script_of_its_loop(
    node: str, port: str, message: str
) -> None:
    data = critic_loop()
    data["nodes"] += [
        {"id": "script-2", "type": "script"},
        {"id": "keyframes-2", "type": "keyframes"},
    ]
    data["edges"] += [
        {"from": "topic.topic", "to": "script-2.topic"},
        {"from": "script-2.script", "to": "keyframes-2.script"},
    ]
    other = {"images": "keyframes-2.images", "script": "script-2.script"}[port]
    for edge in data["edges"]:
        if edge["to"] == f"{node}.{port}":
            edge["from"] = other

    problems = check_workflow(Draft.model_validate(data)).problems

    assert any(message in problem.message for problem in problems)
