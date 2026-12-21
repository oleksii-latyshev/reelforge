from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from reelforge.app import create_app
from reelforge.core import Settings
from tests.modules.saved_workflows.builders import A_NOTE, a_workflow_body


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(create_app(Settings(jobs=tmp_path / "jobs"))) as client:
        yield client


def save(client: TestClient, workflow: dict[str, Any]) -> dict[str, Any]:
    response = client.post("/api/workflows", json=workflow)
    assert response.status_code == 201, response.text
    saved: dict[str, Any] = response.json()
    return saved


def test_a_saved_workflow_opens_with_its_notes(client: TestClient) -> None:
    workflow = a_workflow_body("Night reel", notes=[A_NOTE])

    saved = save(client, workflow)

    assert saved["workflow"] == workflow
    assert client.get(f"/api/workflows/{saved['id']}").json() == saved
    assert [item["name"] for item in client.get("/api/workflows").json()] == ["Night reel"]


def test_a_taken_name_gets_a_number_and_replaces_nothing(client: TestClient) -> None:
    first = save(client, a_workflow_body("Reel"))

    second = save(client, a_workflow_body("reel", notes=[A_NOTE]))

    assert (second["name"], second["workflow"]["name"]) == ("reel 2", "reel 2")
    assert client.get(f"/api/workflows/{first['id']}").json() == first


def test_saving_again_and_renaming_keep_the_id(client: TestClient) -> None:
    saved = save(client, a_workflow_body("Reel"))

    renamed = client.put(
        f"/api/workflows/{saved['id']}", json=a_workflow_body("Reel of mine", notes=[A_NOTE])
    ).json()

    assert (renamed["id"], renamed["name"]) == (saved["id"], "Reel of mine")
    assert renamed["workflow"]["notes"] == [A_NOTE]


@pytest.mark.parametrize("name", ["other", "Explainer reel"], ids=["saved", "built in"])
def test_renaming_to_a_taken_name_is_409_workflow_name_taken(client: TestClient, name: str) -> None:
    save(client, a_workflow_body("Other"))
    url = f"/api/workflows/{save(client, a_workflow_body('Reel'))['id']}"

    response = client.put(url, json=a_workflow_body(name))

    assert (response.status_code, response.json()["code"]) == (409, "workflow_name_taken")
    assert client.get(url).json()["name"] == "Reel"


@pytest.mark.parametrize(
    ("method", "body"), [("GET", None), ("PUT", a_workflow_body()), ("DELETE", None)]
)
def test_a_deleted_workflow_is_404_saved_workflow_not_found(
    client: TestClient, method: str, body: dict[str, Any] | None
) -> None:
    url = f"/api/workflows/{save(client, a_workflow_body())['id']}"
    client.delete(url)

    response = client.request(method, url, json=body)

    assert (response.status_code, response.json()["code"]) == (404, "saved_workflow_not_found")


def test_a_workflow_without_a_name_is_422_workflow_not_keepable(client: TestClient) -> None:
    response = client.post("/api/workflows", json=a_workflow_body("   "))

    assert (response.status_code, response.json()["code"]) == (422, "workflow_not_keepable")


def test_deleting_a_workflow_leaves_the_jobs_it_ran(client: TestClient) -> None:
    saved = save(client, a_workflow_body("Reel"))
    job = client.post("/api/jobs", json={"topic": "Tides", "workflow": saved["workflow"]}).json()

    client.delete(f"/api/workflows/{saved['id']}")

    assert client.get(f"/api/jobs/{job['id']}/workflow").json()["name"] == "Reel"
