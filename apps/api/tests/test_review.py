"""The review step: the job waits for the user's approval, then goes on, with a fake LLM."""

import json
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from reelforge.app import create_app
from reelforge.notify import job_event
from reelforge.pipeline.job import approve, regenerate_scene
from reelforge.pipeline.script import read_script, script_path
from reelforge.queue import store
from reelforge.queue.worker import run_next
from reelforge.workflow.engine import run_workflow
from reelforge.workflow.model import Workflow
from reelforge.workflow.review import APPROVAL_FILE, AwaitingReview
from tests.test_loop import Writer
from tests.test_pipeline import TOPIC


class Counted(Writer):
    """The fake Qwen3, counting how often the model is unloaded."""

    def __init__(self, scores: list[int]) -> None:
        super().__init__(scores)
        self.unloads = 0

    def unload(self) -> None:
        self.unloads += 1


def reviewed() -> Workflow:
    """Topic, script, the review, then a critic that reads the approved script."""
    return Workflow.model_validate(
        {
            "name": "Reviewed",
            "nodes": [
                {"id": "topic", "type": "topic", "params": {"text": TOPIC}},
                {"id": "script", "type": "script"},
                {"id": "review", "type": "review"},
                {"id": "critic", "type": "agent"},
            ],
            "edges": [
                {"from": "topic.topic", "to": "script.topic"},
                {"from": "script.script", "to": "review.script"},
                {"from": "review.script", "to": "critic.script"},
            ],
        }
    )


def job_status(db: sqlite3.Connection, job_id: str) -> str:
    row: Any = store.get_job(db, job_id)
    return str(row["status"])


def run(fake: Writer, job: Path) -> None:
    run_workflow(reviewed(), job, {"ollama": fake.make}, lambda line: None)


def test_the_run_stops_at_the_review_with_the_model_unloaded(tmp_path: Path) -> None:
    fake = Counted([9])

    with pytest.raises(AwaitingReview) as waiting:
        run(fake, tmp_path)

    assert waiting.value.node_id == "review"
    assert (fake.drafts, fake.critiques, fake.unloads) == (1, 0, 1)
    assert not script_path(tmp_path / "review").exists()


def test_an_approved_script_goes_on_and_is_not_written_again(tmp_path: Path) -> None:
    with pytest.raises(AwaitingReview):
        run(Writer([9]), tmp_path)

    assert approve(tmp_path) == ["review"]
    fake = Writer([9])
    run(fake, tmp_path)

    assert (fake.drafts, fake.critiques) == (0, 1)
    assert read_script(tmp_path / "review") == read_script(tmp_path / "script")
    assert approve(tmp_path) == []  # nothing left to approve


def test_a_script_changed_after_the_approval_waits_again(tmp_path: Path) -> None:
    with pytest.raises(AwaitingReview):
        run(Writer([9]), tmp_path)
    approve(tmp_path)
    script = read_script(tmp_path / "script")
    script.character = "a purple octopus"
    script_path(tmp_path / "script").write_text(script.model_dump_json(), encoding="utf-8")

    with pytest.raises(AwaitingReview):
        run(Writer([9]), tmp_path)


def test_a_scene_redrawn_after_the_review_needs_no_new_approval(tmp_path: Path) -> None:
    with pytest.raises(AwaitingReview):
        run(Writer([9]), tmp_path)
    approve(tmp_path)
    run(Writer([9]), tmp_path)

    regenerate_scene(tmp_path, 2, "a reef at night")
    run(Writer([9]), tmp_path)

    assert read_script(tmp_path / "review").scenes[1].image_prompt == "a reef at night"


def test_the_worker_waits_and_the_api_approval_lets_it_finish(tmp_path: Path) -> None:
    db = store.connect(tmp_path / "reelforge.db")
    job_id = store.create_job(db, TOPIC, workflow=reviewed())

    assert run_next(db, tmp_path, {"ollama": Writer([9]).make})

    steps = {row["name"]: row["status"] for row in store.get_steps(db, job_id)}
    assert job_status(db, job_id) == "waiting"
    assert steps == {"script": "done", "review": "waiting", "critic": "pending"}
    assert job_event(db, job_id, tmp_path / job_id).event == "job.waiting"
    assert not run_next(db, tmp_path)  # a waiting job does not hold the queue

    with TestClient(create_app(tmp_path)) as client:
        approved = client.post(f"/api/jobs/{job_id}/review")
        again = client.post(f"/api/jobs/{job_id}/review")

    assert approved.status_code == 202
    assert approved.json()["status"] == "queued"
    assert again.status_code == 409
    assert json.loads((tmp_path / job_id / "review" / APPROVAL_FILE).read_text())["script"]
    fake = Writer([9])
    assert run_next(db, tmp_path, {"ollama": fake.make})
    assert job_status(db, job_id) == "done"
    assert (fake.drafts, fake.critiques) == (0, 1)


OLD_SCHEMA = """
CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    providers TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'done', 'failed')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    workflow_id TEXT
);
CREATE TABLE node_runs (
    job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    node_id TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'done', 'failed', 'skipped')),
    scenes_done INTEGER NOT NULL DEFAULT 0,
    scenes_total INTEGER,
    seconds REAL,
    peak_memory_mb INTEGER,
    error TEXT,
    round INTEGER,
    PRIMARY KEY (job_id, node_id)
);
INSERT INTO jobs (id, topic, status) VALUES ('old', 'Octopuses', 'done');
INSERT INTO node_runs (job_id, position, node_id, type, status, seconds)
    VALUES ('old', 1, 'script', 'script', 'done', 25.5);
"""


def test_a_database_from_before_the_review_gets_the_waiting_status(tmp_path: Path) -> None:
    path = tmp_path / "reelforge.db"
    with sqlite3.connect(path) as old:
        old.executescript(OLD_SCHEMA)

    db = store.connect(path)
    store.wait_for_review(db, "old", "script")

    row: Any = store.get_job(db, "old")
    assert (row["topic"], row["status"]) == ("Octopuses", "waiting")
    assert [(s["name"], s["status"], s["seconds"]) for s in store.get_steps(db, "old")] == [
        ("script", "waiting", 25.5)
    ]
    with db:
        db.execute("DELETE FROM jobs WHERE id = 'old'")  # the foreign key holds after the copy
    assert store.get_steps(db, "old") == []
    assert store.connect(path)  # a second connect finds nothing to migrate
