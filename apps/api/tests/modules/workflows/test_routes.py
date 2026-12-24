import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from reelforge.app import create_app
from reelforge.core import Settings
from reelforge.modules.workflows.domain.providers import PROVIDERS

STEPS = ("script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble")


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(create_app(Settings(jobs=tmp_path / "jobs"))) as client:
        yield client


def test_health_reports_ok(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_nodes_lists_every_node_type_with_its_ports_and_params(client: TestClient) -> None:
    nodes = {node["type"]: node for node in client.get("/api/nodes").json()}

    assert list(nodes) == [
        "topic",
        "script",
        "agent",
        "review",
        "keyframes",
        "frame-critic",
        *STEPS[2:],
    ]
    keyframes = nodes["keyframes"]
    assert (keyframes["inputs"], keyframes["outputs"]) == (
        {"script": "Script"},
        {"images": "Images"},
    )
    assert keyframes["params"]["properties"]["provider"]["default"] == "flux2-klein"
    providers = {provider["id"]: provider for provider in keyframes["providers"]}
    assert providers["flux2-klein"] | {"title": ""} == {
        "id": "flux2-klein",
        "title": "",
        "local": True,
        "key": None,
        "available": True,
        "live": False,
    }
    assert (providers["fal-flux"]["key"], providers["fal-flux"]["available"]) == ("FAL_KEY", False)
    assert not providers["fal-flux"]["live"]
    voices = {provider["id"]: provider["live"] for provider in nodes["voice"]["providers"]}
    assert voices == {"kokoro": False, "elevenlabs": True}
    assert nodes["assemble"]["providers"] == []
    assert keyframes["answer"] is None
    critic = nodes["agent"]
    assert (critic["inputs"], critic["outputs"]) == ({"script": "Script"}, {"notes": "Notes"})
    assert list(critic["answer"]["properties"]) == [
        "score",
        "weakest_scene",
        "problems",
        "notes",
        "pass_score",
        "passed",
    ]


def test_turborepo_passes_every_cloud_key_to_the_api_and_the_worker() -> None:
    turbo = json.loads((Path(__file__).parents[5] / "turbo.json").read_text())
    keys = {provider.key for provider in PROVIDERS.values() if provider.key}

    for task in ("dev", "worker"):
        assert keys <= set(turbo["tasks"][task]["passThroughEnv"])


def test_templates_lists_the_explainer_reel_first(client: TestClient) -> None:
    templates = client.get("/api/workflows/templates").json()

    assert [template["id"] for template in templates] == [
        "explainer-reel",
        "explainer-with-critic",
        "explainer-with-frame-critic",
        "explainer-with-both-critics",
    ]
    workflow = templates[0]["workflow"]
    assert [node["id"] for node in workflow["nodes"]] == ["topic", *STEPS]
    assert {"from": "script.script", "to": "keyframes.script", "max_rounds": None} in (
        workflow["edges"]
    )


def test_the_template_with_both_critics_explains_itself_and_checks_clean(
    client: TestClient,
) -> None:
    workflow = client.get("/api/workflows/templates").json()[3]["workflow"]

    loops = [edge["from"] for edge in workflow["edges"] if edge["max_rounds"]]
    assert loops == ["critic.notes", "frame-critic.notes"]
    assert all(note["text"] for note in workflow["notes"])
    checked = client.post("/api/workflows/check", json=workflow).json()
    assert checked["problems"] == []
    assert checked["unused"] == []


def test_the_critic_template_loops_reviews_and_checks_clean(client: TestClient) -> None:
    critic = client.get("/api/workflows/templates").json()[1]["workflow"]

    assert {"from": "critic.notes", "to": "script.notes", "max_rounds": 3} in critic["edges"]
    agent = next(node for node in critic["nodes"] if node["id"] == "critic")
    assert agent["params"]["pass_score"] == 8
    takers = {edge["to"] for edge in critic["edges"] if edge["from"] == "review.script"}
    assert {f"{step}.script" for step in ("keyframes", "voice", "assemble")} <= takers
    answer = client.post("/api/workflows/check", json=critic).json()
    assert (answer["problems"], answer["unmeasured"], answer["unused"]) == ([], [], [])
    providers = [node["params"].get("provider") for node in critic["nodes"]]
    local = {name for name, provider in PROVIDERS.items() if provider.local}
    assert set(filter(None, providers)) <= local
