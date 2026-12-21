"""`POST /api/workflows/check`, and the answers the canvas's own instant check is held to.

`fixtures/workflow-checks.json` holds graphs with the API's answers. `workflow-checks.test.ts` in
apps/web reads the same file, so the two sets of rules cannot drift apart. When a rule changes,
write the file again: `uv run python apps/api/tests/test_workflow_check.py`.
"""

import json
from dataclasses import asdict
from itertools import product
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from reelforge.app import create_app
from reelforge.workflow import check as checks
from reelforge.workflow.check import MEASURED_GB, check_workflow
from reelforge.workflow.model import Draft, find_problems, template
from reelforge.workflow.nodes import NODE_TYPES, PROVIDERS

SHARED = Path(__file__).parent / "fixtures" / "workflow-checks.json"
Graph = dict[str, Any]


def default() -> Graph:
    return template().model_dump(mode="json", by_alias=True)


def without(graph: Graph, *gone: str) -> Graph:
    """The graph after these nodes are deleted, with their edges."""

    def stays(edge: dict[str, Any]) -> bool:
        return not {edge["from"].split(".")[0], edge["to"].split(".")[0]} & set(gone)

    nodes = [node for node in graph["nodes"] if node["id"] not in gone]
    return {**graph, "nodes": nodes, "edges": [edge for edge in graph["edges"] if stays(edge)]}


def joined(graph: Graph, source: str, target: str) -> Graph:
    """The graph with an edge more; the input lets go of the one it had."""
    others = [edge for edge in graph["edges"] if edge["to"] != target]
    return {**graph, "edges": [*others, {"from": source, "to": target, "max_rounds": None}]}


def with_seconds() -> Graph:
    """The default workflow with a second voice, which nothing uses, and second keyframes."""
    graph = default()
    for node_id in ("voice", "keyframes"):
        node = next(node for node in graph["nodes"] if node["id"] == node_id)
        graph["nodes"].append({**node, "id": f"{node_id}-2"})
        graph = joined(graph, "script.script", f"{node_id}-2.script")
    return graph


def arrows(graph: Graph) -> list[list[str]]:
    """Every pair of steps a new edge can join without breaking a rule."""
    before = len(find_problems(Draft.model_validate(graph)))
    present = {(edge["from"], edge["to"]) for edge in graph["edges"]}
    allowed = set()
    for source, target in product(graph["nodes"], repeat=2):
        outputs = NODE_TYPES[source["type"]].outputs
        inputs = NODE_TYPES[target["type"]].inputs
        for output, port in product(outputs, inputs):
            edge = (f"{source['id']}.{output}", f"{target['id']}.{port}")
            problems = find_problems(Draft.model_validate(joined(graph, *edge)))
            # Joining a free input takes a problem away; a wrong edge leaves or adds one.
            free = edge[1] not in {taken for _, taken in present}
            if edge not in present and len(problems) == before - free:
                allowed.add((source["id"], target["id"]))
    return [list(pair) for pair in sorted(allowed)]


def shared() -> list[dict[str, Any]]:
    graphs = {
        "the default workflow": default(),
        "a second voice and second keyframes": with_seconds(),
        "no voice": without(default(), "voice"),
        "only script and motion": without(
            default(), "topic", "keyframes", "depth", "voice", "subtitles", "assemble"
        ),
        "no steps": {**default(), "nodes": [], "edges": []},
    }
    return [
        {
            "name": name,
            "workflow": graph,
            "check": asdict(check_workflow(Draft.model_validate(graph))),
            "arrows": arrows(graph),
        }
        for name, graph in graphs.items()
    ]


def test_the_shared_file_holds_the_answers_of_the_api() -> None:
    assert json.loads(SHARED.read_text(encoding="utf-8")) == shared()


@pytest.fixture
def client(tmp_path: Path) -> TestClient:
    return TestClient(create_app(tmp_path))


def ask(client: TestClient, graph: Graph) -> dict[str, Any]:
    response = client.post("/api/workflows/check", json=graph)
    assert response.status_code == 200, response.text
    answer: dict[str, Any] = response.json()
    return answer


def test_the_default_workflow_is_ready_and_under_the_limit(
    client: TestClient, tmp_path: Path
) -> None:
    assert ask(client, default()) == {
        "problems": [],
        "peak": {"node": "keyframes", "gb": 10.8},
        "limit_gb": 11.0,
        "unmeasured": [],
        "unused": [],
    }
    assert client.get("/api/jobs").json() == []


def test_every_problem_is_returned_with_its_step(client: TestClient) -> None:
    problems = ask(client, without(default(), "depth", "voice"))["problems"]

    assert [(problem["node"], problem["port"]) for problem in problems] == [
        ("subtitles", "audio"),
        ("motion", "depth"),
        ("motion", "audio"),
        ("assemble", "audio"),
    ]


def test_a_missing_key_a_loop_and_a_wrong_edge_are_problems(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    cloud = default()
    next(n for n in cloud["nodes"] if n["id"] == "voice")["params"]["provider"] = "elevenlabs"
    [key] = ask(client, cloud)["problems"]
    assert key["node"] == "voice"
    assert "needs ELEVENLABS_API_KEY" in key["message"]

    [wrong] = ask(client, joined(default(), "voice.audio", "depth.images"))["problems"]
    assert wrong["node"] == "depth"
    assert "joins Audio to Images" in wrong["message"]

    back = default()
    back["edges"].append({"from": "depth.depth", "to": "motion.depth", "max_rounds": 2})
    assert ask(client, back)["problems"][0]["node"] == "motion"


def test_a_step_without_a_measurement_is_named_not_guessed(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FAL_KEY", "test")
    graph = default()
    for node in graph["nodes"]:
        if node["id"] in ("keyframes", "motion"):
            node["params"]["provider"] = "fal-flux" if node["id"] == "keyframes" else "fal-kling"

    answer = ask(client, graph)

    assert answer["unmeasured"] == ["keyframes", "motion"]
    assert answer["peak"] == {"node": "script", "gb": 6.2}


def test_video_scenes_count_the_video_model(client: TestClient) -> None:
    graph = without(default(), "topic", "script", "keyframes", "depth", "voice", "subtitles")
    next(n for n in graph["nodes"] if n["id"] == "motion")["params"]["video"] = True

    assert ask(client, graph)["peak"] == {"node": "motion", "gb": 9.8}


def test_the_peak_can_be_over_the_limit(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(checks.MEASURED_GB, "mflux", 16.2)

    answer = ask(client, default())

    assert answer["peak"]["gb"] > answer["limit_gb"]
    assert answer["problems"] == []


def test_every_local_provider_is_measured() -> None:
    assert {name for name, provider in PROVIDERS.items() if provider.local} <= set(MEASURED_GB)


def test_a_body_that_is_not_a_workflow_gets_one_line(client: TestClient) -> None:
    response = client.post("/api/workflows/check", json={"nodes": "no"})

    assert response.status_code == 422
    assert response.json()["code"] == "request_not_valid"
    assert isinstance(response.json()["message"], str)


if __name__ == "__main__":
    SHARED.write_text(json.dumps(shared(), indent=2) + "\n", encoding="utf-8")
