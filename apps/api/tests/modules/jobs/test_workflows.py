import json
from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

from reelforge.cli import JobProviders, job_workflow_for
from reelforge.modules.jobs import SqliteJobStore
from reelforge.modules.workflows import parse
from reelforge.providers.cloud.elevenlabs import KEY_VARIABLE
from tests.modules.jobs.builders import (
    STEPS,
    TOPIC,
    create,
    explainer,
)


def test_a_job_can_run_its_own_workflow(client: TestClient, store: SqliteJobStore) -> None:
    workflow = explainer()
    workflow["name"] = "Two takes"
    workflow["nodes"][2]["id"] = "drawn"
    workflow["edges"] = [
        {key: value.replace("keyframes.", "drawn.") for key, value in edge.items() if value}
        for edge in workflow["edges"]
    ]

    job = client.post("/api/jobs", json={"topic": TOPIC, "workflow": workflow}).json()

    assert [step["name"] for step in job["steps"]] == ["script", "drawn", *STEPS[2:]]
    stored = store.find(job["id"])
    assert stored is not None
    assert json.loads(stored.definition or "")["name"] == "Two takes"


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (
            lambda w: w["edges"].pop(),
            "Input assemble.words (Words) is not connected; add an edge from a Words output.",
        ),
        (
            lambda w: w["edges"].append({"from": "voice.audio", "to": "depth.images"}),
            "Edge voice.audio → depth.images joins Audio to Images; "
            "an edge must join ports of the same type.",
        ),
        (
            lambda w: w["nodes"][2]["params"].update(provider="fal-flux"),
            "Node 'keyframes' (keyframes): The fal-flux provider needs FAL_KEY, which is not set. "
            "Add it to .env (see .env.example) or choose a local provider.",
        ),
    ],
)
def test_an_invalid_workflow_is_422_with_one_line(
    client: TestClient, change: Callable[[Any], object], message: str
) -> None:
    workflow = explainer()
    change(workflow)

    response = client.post("/api/jobs", json={"topic": TOPIC, "workflow": workflow})

    assert response.status_code == 422
    assert response.json() == {"code": "request_not_valid", "message": message}


def test_a_workflow_keeps_its_voice_when_the_request_names_none(
    client: TestClient, store: SqliteJobStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")
    workflow = explainer()
    workflow["nodes"][4]["params"] = {"provider": "elevenlabs"}

    job_id = client.post("/api/jobs", json={"topic": TOPIC, "workflow": workflow}).json()["id"]

    claimed = store.claim()
    assert claimed is not None and claimed.id == job_id
    assert claimed.definition is not None
    chosen = job_workflow_for(
        TOPIC, parse(claimed.definition), JobProviders.model_validate_json(claimed.providers)
    )
    assert chosen.node("voice").params["provider"] == "elevenlabs"


def test_a_job_shows_the_workflow_it_runs_with_its_topic_and_voice(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")
    job_id = create(client, providers={"voice": "elevenlabs"})

    workflow = client.get(f"/api/jobs/{job_id}/workflow").json()

    params = {node["id"]: node["params"] for node in workflow["nodes"]}
    assert list(params) == ["topic", *STEPS]
    assert params["topic"] == {"text": TOPIC}
    assert params["voice"] == {"provider": "elevenlabs"}
    assert {"from": "topic.topic", "to": "script.topic", "max_rounds": None} in workflow["edges"]


def test_a_job_shows_its_own_workflow(client: TestClient) -> None:
    job_id = create(client, workflow={**explainer(), "name": "Two takes"})

    assert client.get(f"/api/jobs/{job_id}/workflow").json()["name"] == "Two takes"


def test_the_workflow_of_a_job_whose_key_was_removed_is_409_with_one_line(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")
    job_id = create(client, providers={"voice": "elevenlabs"})
    monkeypatch.delenv(KEY_VARIABLE)

    response = client.get(f"/api/jobs/{job_id}/workflow")

    assert response.status_code == 409
    assert response.json()["code"] == "job_workflow_unavailable"
    assert KEY_VARIABLE in response.json()["message"]


def test_the_workflow_of_an_unknown_job_is_404(client: TestClient) -> None:
    response = client.get("/api/jobs/nope/workflow")

    assert (response.status_code, response.json()["code"]) == (404, "job_not_found")
