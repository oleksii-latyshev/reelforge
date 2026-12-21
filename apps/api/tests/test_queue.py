"""The SQLite queue and the worker, with the fake models of `test_pipeline`."""

import json
import shutil
import sqlite3
from collections import Counter
from collections.abc import Callable, Iterator, Sequence
from pathlib import Path
from typing import Any

import pytest

from reelforge.cli import JobProviders
from reelforge.providers.image import ImageRequest
from reelforge.providers.llm import LLMError
from reelforge.queue import store
from reelforge.queue.worker import UNEXPECTED, run_next
from reelforge.workflow.engine import Providers
from reelforge.workflow.model import order, parse, template
from tests.test_pipeline import SCENES, Models, fakes

TOPIC = "Why octopuses have three hearts"
# The steps a job of the `explainer-reel` template shows, and those that count scenes.
STEPS = ("script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble")
SCENE_STEPS = ("keyframes", "depth", "voice", "subtitles", "motion")

needs_ffmpeg = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg is not installed",
)


@pytest.fixture
def db(tmp_path: Path) -> sqlite3.Connection:
    return store.connect(tmp_path / "reelforge.db")


def job_status(db: sqlite3.Connection, job_id: str) -> str:
    status: str = db.execute("SELECT status FROM jobs WHERE id = ?", (job_id,)).fetchone()[0]
    return status


def job_steps(db: sqlite3.Connection, job_id: str) -> list[sqlite3.Row]:
    return store.get_steps(db, job_id)


def test_node_runs_are_stored_in_the_scheduler_order(db: sqlite3.Connection) -> None:
    job_id = store.create_job(db, TOPIC)

    nodes = [(row["node_id"], row["type"]) for row in store.get_nodes(db, job_id)]
    assert nodes == [(node.id, node.type) for node in order(template())]
    assert tuple(row["name"] for row in job_steps(db, job_id)) == STEPS


def test_a_new_job_is_queued_with_every_step_pending(db: sqlite3.Connection) -> None:
    job_id = store.create_job(db, TOPIC)

    assert job_status(db, job_id) == "queued"
    assert [(row["name"], row["status"]) for row in job_steps(db, job_id)] == [
        (name, "pending") for name in STEPS
    ]


@needs_ffmpeg
def test_worker_runs_the_oldest_queued_job_then_the_next(
    db: sqlite3.Connection, tmp_path: Path
) -> None:
    models = Models()
    first = store.create_job(db, TOPIC)
    second = store.create_job(db, "Why the sky is blue")

    assert run_next(db, tmp_path, fakes(models))

    assert (job_status(db, first), job_status(db, second)) == ("done", "queued")
    assert (tmp_path / first / "assemble" / "final.mp4").exists()
    assert models.most_at_once == 1
    for row in job_steps(db, first):
        assert row["status"] == "done"
        assert row["seconds"] is not None
        assert row["peak_memory_mb"] > 0
        assert row["error"] is None
        if row["name"] in SCENE_STEPS:
            assert (row["scenes_done"], row["scenes_total"]) == (6, 6)
        else:
            assert (row["scenes_done"], row["scenes_total"]) == (0, None)

    assert run_next(db, tmp_path, fakes(models))
    assert job_status(db, second) == "done"
    assert not run_next(db, tmp_path, fakes(models))


@needs_ffmpeg
def test_a_restarted_worker_resumes_the_running_job_without_redoing_finished_steps(
    db: sqlite3.Connection, tmp_path: Path
) -> None:
    interrupted = store.create_job(db, TOPIC)
    queued = store.create_job(db, "Why the sky is blue")
    # The worker is killed while the voice step speaks scene 3.
    with pytest.raises(KeyboardInterrupt):
        run_next(db, tmp_path, fakes(Models(), kill_voice_at=3))
    statuses = {row["name"]: row["status"] for row in job_steps(db, interrupted)}
    assert job_status(db, interrupted) == "running"
    assert [statuses[name] for name in ("depth", "voice", "subtitles")] == [
        "done", "running", "pending",
    ]  # fmt: skip
    script_seconds = job_steps(db, interrupted)[0]["seconds"]

    resumed = Models()
    assert run_next(db, tmp_path, fakes(resumed))

    assert (job_status(db, interrupted), job_status(db, queued)) == ("done", "queued")
    assert all(row["status"] == "done" for row in job_steps(db, interrupted))
    # Finished steps load no model; voice redoes only the scenes it had not spoken.
    assert set(resumed.calls) == {"voice", "transcriber", "motion"}
    assert resumed.calls["voice"] == SCENES - 2
    assert job_steps(db, interrupted)[0]["seconds"] == script_seconds


@needs_ffmpeg
def test_scene_progress_is_stored_while_a_step_runs(
    db: sqlite3.Connection, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: dict[str, list[int]] = {name: [] for name in SCENE_STEPS}
    update = store.update_node

    def follow(db: sqlite3.Connection, job_id: str, node_id: str, **fields: Any) -> None:
        update(db, job_id, node_id, **fields)
        row = next((row for row in job_steps(db, job_id) if row["name"] == node_id), None)
        if row and row["status"] == "running" and "scenes_done" in fields:
            assert row["scenes_total"] == SCENES
            seen[node_id].append(row["scenes_done"])

    monkeypatch.setattr(store, "update_node", follow)
    store.create_job(db, TOPIC)
    with pytest.raises(KeyboardInterrupt):  # killed while the voice step speaks scene 3
        run_next(db, tmp_path, fakes(Models(), kill_voice_at=3))
    assert seen["keyframes"] == list(range(SCENES + 1))
    assert seen["voice"] == [0, 1, 2]

    assert run_next(db, tmp_path, fakes(Models()))

    # The resumed step starts from the scenes it already has.
    assert seen["voice"] == [0, 1, 2, *range(2, SCENES + 1)]
    for name in ("depth", "subtitles", "motion"):
        assert seen[name] == list(range(SCENES + 1))


class OllamaDown:
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        raise LLMError("Ollama is not running. Start it and press Retry.")

    def unload(self) -> None:
        pass


class BrokenImages:
    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        raise ZeroDivisionError

    def unload(self) -> None:
        pass


@pytest.mark.parametrize(
    ("break_step", "failed", "error"),
    [
        (
            lambda providers: {**providers, "ollama": OllamaDown},
            "script",
            "Ollama is not running. Start it and press Retry.",
        ),
        (lambda providers: {**providers, "mflux": BrokenImages}, "keyframes", UNEXPECTED),
    ],
)
def test_a_failed_step_keeps_its_error_and_fails_the_job(
    db: sqlite3.Connection,
    tmp_path: Path,
    break_step: Callable[[Providers], Providers],
    failed: str,
    error: str,
) -> None:
    providers = break_step(fakes(Models()))
    job_id = store.create_job(db, TOPIC)

    assert run_next(db, tmp_path, providers)

    assert job_status(db, job_id) == "failed"
    rows = {row["name"]: row for row in job_steps(db, job_id)}
    assert rows[failed]["status"] == "failed"
    assert rows[failed]["error"] == error
    assert rows[failed]["seconds"] is not None
    assert rows["assemble"]["status"] == "pending"


def test_the_worker_runs_the_voice_the_job_chose(
    db: sqlite3.Connection, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ELEVENLABS_API_KEY", "test-key")
    providers = {**fakes(Models()), "ollama": OllamaDown}  # fails fast; only the choice matters
    default = store.create_job(db, TOPIC)
    eleven = store.create_job(db, TOPIC, JobProviders(voice="elevenlabs").model_dump_json())

    assert run_next(db, tmp_path, providers)
    assert run_next(db, tmp_path, providers)

    voices = [
        parse((tmp_path / job_id / "workflow.json").read_text()).node("voice").params["provider"]
        for job_id in (default, eleven)
    ]
    assert voices == ["kokoro", "elevenlabs"]
    assert job_status(db, default) == job_status(db, eleven) == "failed"


def test_a_job_whose_cloud_key_is_gone_fails_with_one_line(
    db: sqlite3.Connection, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ELEVENLABS_API_KEY", "test-key")
    job_id = store.create_job(db, TOPIC, JobProviders(voice="elevenlabs").model_dump_json())
    monkeypatch.delenv("ELEVENLABS_API_KEY")

    assert run_next(db, tmp_path, fakes(Models()))

    assert job_status(db, job_id) == "failed"
    script = job_steps(db, job_id)[0]
    assert (script["name"], script["status"]) == ("script", "failed")
    assert "needs ELEVENLABS_API_KEY" in script["error"]


def test_a_database_made_before_the_providers_column_gets_it(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE jobs (id TEXT PRIMARY KEY, topic TEXT NOT NULL,"
        " status TEXT NOT NULL DEFAULT 'queued',"
        " created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));"
        "INSERT INTO jobs (id, topic) VALUES ('a', 'old topic');"
    )
    old.commit()
    old.close()

    db = store.connect(path)

    claimed = store.claim(db)
    assert claimed is not None
    assert tuple(claimed) == ("a", "old topic", "{}", None)


def test_a_database_with_steps_moves_them_to_node_runs(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE jobs (id TEXT PRIMARY KEY, topic TEXT NOT NULL,"
        " providers TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'queued',"
        " created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));"
        "CREATE TABLE steps (job_id TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL,"
        " status TEXT NOT NULL DEFAULT 'pending', scenes_done INTEGER NOT NULL DEFAULT 0,"
        " scenes_total INTEGER, seconds REAL, peak_memory_mb INTEGER, error TEXT,"
        " PRIMARY KEY (job_id, name));"
        "INSERT INTO jobs (id, topic, status) VALUES ('a', 'old topic', 'done');"
    )
    old.executemany(
        "INSERT INTO steps (job_id, position, name, status, seconds) VALUES ('a', ?, ?, 'done', 1)",
        list(enumerate(STEPS)),
    )
    old.commit()
    old.close()

    db = store.connect(path)

    assert [(row["name"], row["status"]) for row in job_steps(db, "a")] == [
        (name, "done") for name in STEPS
    ]
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert "steps" not in tables
    assert store.get_workflow(db, "a") is None


@needs_ffmpeg
def test_a_job_folder_from_before_workflows_ends_with_every_step_done(
    db: sqlite3.Connection, tmp_path: Path
) -> None:
    job_id = store.create_job(db, TOPIC)
    assert run_next(db, tmp_path, fakes(Models()))
    # What the folder looked like before Stage 10: no topic node, no workflow.json, no cache keys.
    job_dir = tmp_path / job_id
    metrics = json.loads((job_dir / "metrics.json").read_text())
    metrics["steps"] = {
        name: {key: step[key] for key in ("status", "seconds", "peak_bytes")}
        for name, step in metrics["steps"].items()
        if name != "topic"
    }
    (job_dir / "metrics.json").write_text(json.dumps(metrics))
    (job_dir / "workflow.json").unlink()
    shutil.rmtree(job_dir / "topic")
    db.execute("UPDATE jobs SET status = 'queued' WHERE id = ?", (job_id,))
    db.commit()
    models = Models()

    assert run_next(db, tmp_path, fakes(models))

    assert models.calls == Counter()
    assert [(row["name"], row["status"]) for row in job_steps(db, job_id)] == [
        (name, "done") for name in STEPS
    ]
