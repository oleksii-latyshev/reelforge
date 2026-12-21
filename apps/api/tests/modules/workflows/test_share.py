import json
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from reelforge.app import create_app
from reelforge.core import Settings, connect
from reelforge.modules.jobs import ClaimedJob, SqliteJobStore
from reelforge.modules.workflows import template

NOTE = {"id": "note-1", "text": "Slow step", "position": {"x": 0, "y": 320}}


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(create_app(Settings(jobs=tmp_path / "jobs"))) as client:
        yield client


def named(name: str, **changes: object) -> dict[str, Any]:
    data = template().model_dump(mode="json", by_alias=True)
    return {**data, "name": name, **changes}


def save(client: TestClient, workflow: dict[str, Any]) -> dict[str, Any]:
    response = client.post("/api/workflows", json=workflow)
    assert response.status_code == 201, response.text
    saved: dict[str, Any] = response.json()
    return saved


def refusal(client: TestClient, content: object) -> str:
    body = content if isinstance(content, bytes) else json.dumps(content).encode()
    response = client.post("/api/workflows/import", content=body)
    body = response.json()
    codes = {413: "workflow_file_too_large", 422: "workflow_file_not_valid"}
    assert codes[response.status_code] == body["code"], response.text
    message: str = body["message"]
    assert "\n" not in message
    return message


def test_an_unfinished_workflow_and_one_without_its_key_can_be_kept(
    client: TestClient, provider_keys: Callable[..., None]
) -> None:
    provider_keys()
    workflow = named("Draft", edges=[])
    workflow["nodes"][2]["params"]["provider"] = "fal-flux"

    assert save(client, workflow)["workflow"]["nodes"] == workflow["nodes"]
    imported = client.post("/api/workflows/import", json=workflow)
    assert (imported.status_code, imported.json()) == (200, workflow)
    assert save(client, named("Empty", nodes=[], edges=[]))["workflow"]["nodes"] == []


def test_an_import_stores_nothing(client: TestClient) -> None:
    saved = save(client, named("Reel"))

    assert client.post("/api/workflows/import", json=named("Reel", notes=[NOTE])).is_success
    assert client.get(f"/api/workflows/{saved['id']}").json() == saved
    assert len(client.get("/api/workflows").json()) == 1


def test_a_file_from_before_notes_is_imported(client: TestClient) -> None:
    old = named("Old")
    del old["notes"]
    assert client.post("/api/workflows/import", json=old).json()["notes"] == []


def with_step(**fields: object) -> dict[str, Any]:
    workflow = named("Reel")
    workflow["nodes"][1] = {**workflow["nodes"][1], **fields}
    return workflow


@pytest.mark.parametrize(
    ("content", "message"),
    [
        (b"PK\x03\x04", "not JSON"),
        (b"", "not JSON"),
        (b"\xff\xfe{", "not JSON"),
        (b"[" * 5000, "not JSON"),
        ([1, 2], "no workflow in it"),
        ({"name": "Reel"}, "no workflow in it"),
        (b" " * (256 * 1024 + 1), "larger than 256 KB"),
        (named("Reel", version=2), "newer Reelforge"),
        (named("Reel", version=2, agents=[]), "newer Reelforge"),
        (named("  "), "has no name"),
        (with_step(type="critic"), "no step 'critic'"),
        (with_step(params={"provider": "gpt-9"}), "no model 'gpt-9'"),
        (with_step(params={"provider": ["ollama"]}), "no model"),
        (with_step(params={"api_key": "secret"}), "api_key"),
        (with_step(position={"x": 1e9, "y": 0}), "not valid"),
        (named("Reel", notes=[NOTE, NOTE]), "Two notes"),
        (named("Reel", edges=[{"from": "voice.audio", "to": "nobody.audio"}]), "nobody"),
        (named("Reel", notes=[{**NOTE, "id": f"note-{n}"} for n in range(101)]), "100 notes"),
    ],
)
def test_a_bad_file_is_refused_in_plain_words(
    client: TestClient, content: object, message: str
) -> None:
    assert message in refusal(client, content)


def test_numbers_that_are_not_json_and_broken_text_are_refused(client: TestClient) -> None:
    text = json.dumps(named("Reel", notes=[NOTE]))
    for found, put in (("320", "NaN"), ("320", "1e999"), ("Slow step", "\\ud800")):
        assert "not JSON" in refusal(client, text.replace(found, put).encode())


def test_a_database_from_before_saved_workflows_opens(tmp_path: Path) -> None:
    path = tmp_path / "jobs" / "reelforge.db"
    store = SqliteJobStore(lambda: connect(path))
    job = store.create("Tides", "{}", None)
    with connect(path) as db:
        db.execute("DROP TABLE saved_workflows")
        row = db.execute("SELECT id, definition FROM workflows").fetchone()
        definition = json.loads(row["definition"])
        del definition["notes"]
        db.execute("UPDATE workflows SET definition = ?", (json.dumps(definition),))

    with TestClient(create_app(Settings(jobs=tmp_path / "jobs"))) as client:
        assert client.get("/api/workflows").json() == []
        assert client.get(f"/api/jobs/{job}/workflow").json()["notes"] == []
        assert save(client, named("Reel"))["name"] == "Reel"
    assert isinstance(store.claim(), ClaimedJob)


def test_the_import_answers_with_an_api_error_code(client: TestClient) -> None:
    too_large = client.post("/api/workflows/import", content=b" " * (256 * 1024 + 1))
    not_json = client.post("/api/workflows/import", content=b"PK")

    assert (too_large.status_code, too_large.json()["code"]) == (413, "workflow_file_too_large")
    assert (not_json.status_code, not_json.json()["code"]) == (422, "workflow_file_not_valid")
    assert set(not_json.json()) == {"code", "message"}
