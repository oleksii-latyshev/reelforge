import json
import sqlite3
from collections.abc import Callable
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from reelforge.core import ELEVENLABS_KEY
from reelforge.modules.jobs import SqliteJobStore
from reelforge.modules.workflows import template
from tests.modules.jobs.builders import (
    STEPS,
    TOPIC,
    create,
)


def test_create_returns_a_queued_job_with_every_step_pending(client: TestClient) -> None:
    response = client.post("/api/jobs", json={"topic": f"  {TOPIC}  "})

    assert response.status_code == 201
    job = response.json()
    assert (job["topic"], job["status"], job["video"]) == (TOPIC, "queued", None)
    assert [step["name"] for step in job["steps"]] == list(STEPS)
    assert job["steps"][0] == {
        "name": "script",
        "status": "pending",
        "scenes_done": 0,
        "scenes_total": None,
        "seconds": None,
        "peak_memory_mb": None,
        "error": None,
        "round": None,
    }


def test_the_default_voice_is_kokoro(client: TestClient, db: sqlite3.Connection) -> None:
    job_id = create(client)

    assert db.execute("SELECT providers FROM jobs WHERE id = ?", (job_id,)).fetchone()[0] == "{}"
    assert template().node("voice").params["provider"] == "kokoro"


@pytest.mark.parametrize(
    ("body", "message"),
    [
        ({"topic": "   "}, "The topic is empty. Enter a topic and try again."),
        (
            {"topic": "x" * 201},
            "The topic is longer than 200 characters. Shorten it and try again.",
        ),
    ],
)
def test_a_bad_topic_is_rejected_with_one_line(
    client: TestClient, body: dict[str, str], message: str
) -> None:
    response = client.post("/api/jobs", json=body)

    assert response.status_code == 422
    assert response.json() == {"code": "request_not_valid", "message": message}


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"topic": 5},
        {"topic": TOPIC, "providers": {"voice": "fal"}},
        {"topic": TOPIC, "providers": {"images": "fal"}},
    ],
)
def test_other_invalid_requests_get_one_line_of_message(
    client: TestClient, body: dict[str, object]
) -> None:
    response = client.post("/api/jobs", json=body)

    assert response.status_code == 422
    assert response.json()["code"] == "request_not_valid"
    assert isinstance(response.json()["message"], str)
    assert "\n" not in response.json()["message"]


def test_a_topic_of_200_characters_is_accepted(client: TestClient) -> None:
    assert client.post("/api/jobs", json={"topic": "x" * 200}).status_code == 201


def test_elevenlabs_without_its_key_is_rejected_at_creation(
    client: TestClient, db: sqlite3.Connection
) -> None:
    response = client.post("/api/jobs", json={"topic": TOPIC, "providers": {"voice": "elevenlabs"}})

    assert response.status_code == 422
    assert response.json()["code"] == "elevenlabs_key_missing"
    assert ELEVENLABS_KEY in response.json()["message"]
    assert db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0] == 0


def test_elevenlabs_with_its_key_is_stored_for_the_worker(
    client: TestClient, db: sqlite3.Connection, provider_keys: Callable[..., None]
) -> None:
    provider_keys(ELEVENLABS_KEY)

    job_id = create(client, providers={"voice": "elevenlabs"})

    stored = db.execute("SELECT providers FROM jobs WHERE id = ?", (job_id,)).fetchone()[0]
    assert json.loads(stored) == {"voice": "elevenlabs"}


def test_get_returns_the_job_or_404(client: TestClient, store: SqliteJobStore) -> None:
    job_id = create(client)
    store.update_node(job_id, "script", status="done", seconds=1.5, peak_memory_mb=300)
    store.set_scenes_total(job_id, STEPS[1:6], 6)

    job = client.get(f"/api/jobs/{job_id}").json()

    assert job["steps"][0]["status"] == "done"
    assert (job["steps"][0]["seconds"], job["steps"][0]["peak_memory_mb"]) == (1.5, 300)
    assert job["steps"][1]["scenes_total"] == 6
    missing = client.get("/api/jobs/nope")
    assert missing.status_code == 404
    assert missing.json() == {
        "code": "job_not_found",
        "message": "This job does not exist. Check the link or start a new video.",
    }


def test_list_returns_the_newest_jobs_first(client: TestClient, store: SqliteJobStore) -> None:
    first, second, third = create(client), create(client), create(client)
    store.finish(first, "done")

    jobs = client.get("/api/jobs").json()

    assert [job["id"] for job in jobs] == [third, second, first]
    assert jobs[2]["status"] == "done"
    assert jobs[2]["video"] == "assemble/final.mp4"
    assert set(jobs[0]) == {"id", "topic", "status", "video", "created_at"}
    assert [job["id"] for job in client.get("/api/jobs?limit=2").json()] == [third, second]
    assert client.get("/api/jobs?limit=0").status_code == 422


def test_a_done_job_names_its_video(client: TestClient, store: SqliteJobStore) -> None:
    job_id = create(client)
    store.finish(job_id, "done")

    assert client.get(f"/api/jobs/{job_id}").json()["video"] == "assemble/final.mp4"


def test_retry_queues_a_failed_job_with_its_failed_step_pending(
    client: TestClient, store: SqliteJobStore
) -> None:
    job_id = create(client)
    store.update_node(job_id, "script", status="done")
    store.update_node(job_id, "keyframes", status="failed", error="Broken.", seconds=3.0)
    store.finish(job_id, "failed")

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
        "round": None,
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
    assert response.json() == {
        "code": "job_not_retryable",
        "message": "Only a failed job can be retried.",
    }


def test_retrying_an_unknown_job_is_404(client: TestClient) -> None:
    response = client.post("/api/jobs/nope/retry")

    assert (response.status_code, response.json()["code"]) == (404, "job_not_found")


def test_a_batch_queues_one_job_per_topic(client: TestClient) -> None:
    response = client.post("/api/jobs/batch", json={"topics": [" Tides ", "Volcanoes"]})

    assert response.status_code == 201
    batch = response.json()
    assert [(job["topic"], job["status"]) for job in batch] == [
        ("Tides", "queued"),
        ("Volcanoes", "queued"),
    ]
    assert client.get("/api/jobs").json() == list(reversed(batch))


@pytest.mark.parametrize(
    ("topics", "message"),
    [
        ([], "There are no topics. Enter at least one and try again."),
        (["Tides", " "], "The topic is empty. Enter a topic and try again."),
        (["Tides"] * 21, "A batch takes up to 20 topics. Remove some and try again."),
    ],
)
def test_a_batch_with_a_bad_topic_queues_nothing(
    client: TestClient, topics: list[str], message: str
) -> None:
    response = client.post("/api/jobs/batch", json={"topics": topics})

    assert (response.status_code, response.json()["message"]) == (422, message)
    assert client.get("/api/jobs").json() == []


def test_a_rerun_queues_a_finished_job_from_the_step(
    client: TestClient, store: SqliteJobStore
) -> None:
    job_id = create(client)
    path = f"/api/jobs/{job_id}/steps/motion/rerun"
    running = client.post(path)
    assert (running.status_code, running.json()["code"]) == (409, "job_still_running")
    for name in STEPS:
        store.update_node(job_id, name, status="done")
    store.finish(job_id, "done")
    missing = client.post(f"/api/jobs/{job_id}/steps/nope/rerun")
    assert (missing.status_code, missing.json()["code"]) == (404, "step_not_found")

    response = client.post(path)

    assert response.status_code == 202
    job = response.json()
    assert (job["status"], job["video"]) == ("queued", None)
    assert [step["name"] for step in job["steps"] if step["status"] == "pending"] == [
        "motion",
        "assemble",
    ]


def test_a_rerun_without_readable_metrics_is_refused_and_deletes_nothing(
    client: TestClient, store: SqliteJobStore, jobs: Path
) -> None:
    job_id = create(client)
    store.finish(job_id, "done")
    clip = jobs / job_id / "motion" / "clip-01.mp4"
    clip.parent.mkdir(parents=True)
    clip.write_bytes(b"clip")
    metrics = jobs / job_id / "metrics.json"
    metrics.write_text('{"steps": {')

    response = client.post(f"/api/jobs/{job_id}/steps/motion/rerun")

    assert (response.status_code, response.json()) == (
        409,
        {
            "code": "job_metrics_unavailable",
            "message": "The metrics.json file of this job is damaged, so its steps cannot be run "
            "again. Make a new video from the topic.",
        },
    )
    assert client.get(f"/api/jobs/{job_id}").json()["status"] == "done"
    assert (clip.read_bytes(), metrics.read_text()) == (b"clip", '{"steps": {')
