"""The HTTP and SSE API on a temporary queue; no worker runs, so tests change the database."""

import json
import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from reelforge import app as app_module
from reelforge.app import create_app
from reelforge.providers.cloud.elevenlabs import KEY_VARIABLE
from reelforge.queue import store

TOPIC = "Why octopuses have three hearts"


@pytest.fixture
def jobs(tmp_path: Path) -> Path:
    return tmp_path / "jobs"


@pytest.fixture
def client(jobs: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(app_module, "POLL_SECONDS", 0.01)
    with TestClient(create_app(jobs)) as client:
        yield client


@pytest.fixture
def db(client: TestClient, jobs: Path) -> sqlite3.Connection:
    client.get("/api/health")  # the database is created by the first request that needs it
    return store.connect(jobs / "reelforge.db")


def create(client: TestClient, **body: object) -> str:
    response = client.post("/api/jobs", json={"topic": TOPIC, **body})
    assert response.status_code == 201
    job_id: str = response.json()["id"]
    return job_id


def test_create_returns_a_queued_job_with_every_step_pending(client: TestClient) -> None:
    response = client.post("/api/jobs", json={"topic": f"  {TOPIC}  "})

    assert response.status_code == 201
    job = response.json()
    assert (job["topic"], job["status"], job["video"]) == (TOPIC, "queued", None)
    assert [step["name"] for step in job["steps"]] == list(store.STEPS)
    assert job["steps"][0] == {
        "name": "script",
        "status": "pending",
        "scenes_done": 0,
        "scenes_total": None,
        "seconds": None,
        "peak_memory_mb": None,
        "error": None,
    }


def test_the_default_voice_is_kokoro(client: TestClient, db: sqlite3.Connection) -> None:
    job_id = create(client)

    assert db.execute("SELECT providers FROM jobs WHERE id = ?", (job_id,)).fetchone()[0] == (
        '{"voice":"kokoro"}'
    )


@pytest.mark.parametrize(
    ("body", "detail"),
    [
        ({"topic": "   "}, "The topic is empty. Enter a topic and try again."),
        (
            {"topic": "x" * 201},
            "The topic is longer than 200 characters. Shorten it and try again.",
        ),
    ],
)
def test_a_bad_topic_is_rejected_with_one_line(
    client: TestClient, body: dict[str, str], detail: str
) -> None:
    response = client.post("/api/jobs", json=body)

    assert response.status_code == 422
    assert response.json() == {"detail": detail}


@pytest.mark.parametrize(
    "body", [{}, {"topic": 5}, {"topic": TOPIC, "providers": {"voice": "fal"}},
             {"topic": TOPIC, "providers": {"images": "fal"}}]
)  # fmt: skip
def test_other_invalid_requests_get_a_string_detail(
    client: TestClient, body: dict[str, object]
) -> None:
    response = client.post("/api/jobs", json=body)

    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)
    assert "\n" not in response.json()["detail"]


def test_a_topic_of_200_characters_is_accepted(client: TestClient) -> None:
    assert client.post("/api/jobs", json={"topic": "x" * 200}).status_code == 201


def test_elevenlabs_without_its_key_is_rejected_at_creation(
    client: TestClient, db: sqlite3.Connection
) -> None:
    response = client.post("/api/jobs", json={"topic": TOPIC, "providers": {"voice": "elevenlabs"}})

    assert response.status_code == 422
    assert KEY_VARIABLE in response.json()["detail"]
    assert db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0] == 0


def test_elevenlabs_with_its_key_is_stored_for_the_worker(
    client: TestClient, db: sqlite3.Connection, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")

    job_id = create(client, providers={"voice": "elevenlabs"})

    stored = db.execute("SELECT providers FROM jobs WHERE id = ?", (job_id,)).fetchone()[0]
    assert json.loads(stored) == {"voice": "elevenlabs"}


def test_get_returns_the_job_or_404(client: TestClient, db: sqlite3.Connection) -> None:
    job_id = create(client)
    store.update_step(db, job_id, "script", status="done", seconds=1.5, peak_memory_mb=300)
    store.set_scenes_total(db, job_id, 6)

    job = client.get(f"/api/jobs/{job_id}").json()

    assert job["steps"][0]["status"] == "done"
    assert (job["steps"][0]["seconds"], job["steps"][0]["peak_memory_mb"]) == (1.5, 300)
    assert job["steps"][1]["scenes_total"] == 6
    missing = client.get("/api/jobs/nope")
    assert missing.status_code == 404
    assert missing.json() == {
        "detail": "This job does not exist. Check the link or start a new video."
    }


def test_a_done_job_names_its_video(client: TestClient, db: sqlite3.Connection) -> None:
    job_id = create(client)
    store.finish_job(db, job_id, "done")

    assert client.get(f"/api/jobs/{job_id}").json()["video"] == "assemble/final.mp4"


def test_retry_queues_a_failed_job_with_its_failed_step_pending(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    store.update_step(db, job_id, "script", status="done")
    store.update_step(db, job_id, "keyframes", status="failed", error="Broken.", seconds=3.0)
    store.finish_job(db, job_id, "failed")

    response = client.post(f"/api/jobs/{job_id}/retry")

    assert response.status_code == 202
    job = response.json()
    assert job["status"] == "queued"
    script, keyframes = job["steps"][:2]
    assert script["status"] == "done"
    assert keyframes | {"scenes_total": None} == {
        "name": "keyframes",
        "status": "pending",
        "scenes_done": 0,
        "scenes_total": None,
        "seconds": None,
        "peak_memory_mb": None,
        "error": None,
    }


@pytest.mark.parametrize("status", ["queued", "running", "done"])
def test_only_a_failed_job_can_be_retried(
    client: TestClient, db: sqlite3.Connection, status: str
) -> None:
    job_id = create(client)
    db.execute("UPDATE jobs SET status = ? WHERE id = ?", (status, job_id))
    db.commit()

    response = client.post(f"/api/jobs/{job_id}/retry")

    assert response.status_code == 409
    assert response.json() == {"detail": "Only a failed job can be retried."}


def test_retrying_an_unknown_job_is_404(client: TestClient) -> None:
    assert client.post("/api/jobs/nope/retry").status_code == 404


def test_files_are_served_from_the_job_folder(client: TestClient, jobs: Path) -> None:
    job_id = create(client)
    (jobs / job_id / "assemble").mkdir(parents=True)
    (jobs / job_id / "assemble" / "final.mp4").write_bytes(b"video")

    response = client.get(f"/api/jobs/{job_id}/files/assemble/final.mp4")

    assert (response.status_code, response.content) == (200, b"video")


@pytest.mark.parametrize(
    "path",
    [
        "missing.txt",
        "assemble",  # a folder
        "../secret.txt",
        "%2e%2e/secret.txt",
        "..%2fsecret.txt",
        "assemble/../../secret.txt",
        "%2Fetc/passwd",
        "/etc/passwd",
        "link/secret.txt",  # a symlink out of the folder
        "link-file",
        "bad%00name",
    ],
)
def test_files_outside_the_job_folder_or_missing_are_404(
    client: TestClient, jobs: Path, path: str
) -> None:
    job_id = create(client)
    (jobs / job_id / "assemble").mkdir(parents=True)
    (jobs / "secret.txt").write_text("secret")
    (jobs / job_id / "link").symlink_to(jobs, target_is_directory=True)
    (jobs / job_id / "link-file").symlink_to(jobs / "secret.txt")

    response = client.get(f"/api/jobs/{job_id}/files/{path}")

    assert response.status_code == 404
    assert b"secret" not in response.content


def test_files_of_an_unknown_job_are_404(client: TestClient, jobs: Path) -> None:
    (jobs / "secret.txt").parent.mkdir(parents=True, exist_ok=True)
    (jobs / "secret.txt").write_text("secret")

    assert client.get("/api/jobs/../files/secret.txt").status_code == 404
    assert client.get("/api/jobs/nope/files/secret.txt").status_code == 404


def read_events(client: TestClient, job_id: str) -> Iterator[tuple[str, dict[str, object]]]:
    """The (event, data) pairs of the stream, as they arrive."""
    with client.stream("GET", f"/api/jobs/{job_id}/events") as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        name = ""
        for line in response.iter_lines():
            if line.startswith("event:"):
                name = line.removeprefix("event:").strip()
            elif line.startswith("data:"):
                yield name, json.loads(line.removeprefix("data:"))


def test_the_stream_of_a_finished_job_sends_everything_then_ends(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    for name in store.STEPS:
        store.update_step(db, job_id, name, status="done")
    store.finish_job(db, job_id, "done")

    received = list(read_events(client, job_id))

    assert [name for name, _ in received] == ["step"] * 7 + ["job"]
    assert [data["name"] for name, data in received[:7]] == list(store.STEPS)
    assert received[7][1] == {"status": "done", "video": "assemble/final.mp4"}


def test_the_stream_of_a_failed_job_carries_the_error(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    store.update_step(db, job_id, "script", status="failed", error="Ollama is not running.")
    store.finish_job(db, job_id, "failed")

    received = list(read_events(client, job_id))

    assert received[0][1]["error"] == "Ollama is not running."
    assert received[-1] == ("job", {"status": "failed", "video": None})


def test_the_stream_follows_changes_made_while_it_is_open(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    received: list[tuple[str, dict[str, object]]] = []

    for name, data in read_events(client, job_id):
        received.append((name, data))
        if len(received) == 8:  # the 7 steps and the job, as the stream starts
            db.execute("UPDATE jobs SET status = 'running' WHERE id = ?", (job_id,))
            db.commit()
            store.update_step(db, job_id, "script", status="running")
        elif len(received) == 10:  # the script step, then the job going to running
            store.update_step(db, job_id, "script", status="failed", error="Boom.")
            store.finish_job(db, job_id, "failed")

    assert [(n, d.get("name") or d.get("status")) for n, d in received[7:]] == [
        ("job", "queued"),
        ("step", "script"),
        ("job", "running"),
        ("step", "script"),
        ("job", "failed"),
    ]
    assert received[-2][1]["error"] == "Boom."


def test_the_stream_of_an_unknown_job_is_404(client: TestClient) -> None:
    response = client.get("/api/jobs/nope/events")

    assert response.status_code == 404
    assert response.json() == {
        "detail": "This job does not exist. Check the link or start a new video."
    }
