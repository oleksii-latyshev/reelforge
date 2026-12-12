"""The SQLite queue and the worker, with the fake models of `test_pipeline`."""

import shutil
import sqlite3
from collections.abc import Callable, Iterator, Sequence
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from test_pipeline import SCENES, Models, fakes

from reelforge.cli import JobProviders, Providers, steps
from reelforge.providers.image import ImageRequest
from reelforge.providers.llm import LLMError
from reelforge.queue import store
from reelforge.queue.worker import UNEXPECTED, run_next

TOPIC = "Why octopuses have three hearts"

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
    return db.execute(
        "SELECT * FROM steps WHERE job_id = ? ORDER BY position", (job_id,)
    ).fetchall()


def test_steps_are_stored_in_the_runner_order() -> None:
    assert tuple(step.name for step in steps(TOPIC, fakes(Models()))) == store.STEPS


def test_a_new_job_is_queued_with_every_step_pending(db: sqlite3.Connection) -> None:
    job_id = store.create_job(db, TOPIC)

    assert job_status(db, job_id) == "queued"
    assert [(row["name"], row["status"]) for row in job_steps(db, job_id)] == [
        (name, "pending") for name in store.STEPS
    ]


@needs_ffmpeg
def test_worker_runs_the_oldest_queued_job_then_the_next(
    db: sqlite3.Connection, tmp_path: Path
) -> None:
    models = Models()
    first = store.create_job(db, TOPIC)
    second = store.create_job(db, "Why the sky is blue")

    assert run_next(db, tmp_path, lambda _: fakes(models))

    assert (job_status(db, first), job_status(db, second)) == ("done", "queued")
    assert (tmp_path / first / "assemble" / "final.mp4").exists()
    assert models.most_at_once == 1
    for row in job_steps(db, first):
        assert row["status"] == "done"
        assert row["seconds"] is not None
        assert row["peak_memory_mb"] > 0
        assert row["error"] is None
        if row["name"] in store.SCENE_STEPS:
            assert (row["scenes_done"], row["scenes_total"]) == (6, 6)
        else:
            assert (row["scenes_done"], row["scenes_total"]) == (0, None)

    assert run_next(db, tmp_path, lambda _: fakes(models))
    assert job_status(db, second) == "done"
    assert not run_next(db, tmp_path, lambda _: fakes(models))


@needs_ffmpeg
def test_a_restarted_worker_resumes_the_running_job_without_redoing_finished_steps(
    db: sqlite3.Connection, tmp_path: Path
) -> None:
    interrupted = store.create_job(db, TOPIC)
    queued = store.create_job(db, "Why the sky is blue")
    # The worker is killed while the voice step speaks scene 3.
    with pytest.raises(KeyboardInterrupt):
        run_next(db, tmp_path, lambda _: fakes(Models(), kill_voice_at=3))
    statuses = {row["name"]: row["status"] for row in job_steps(db, interrupted)}
    assert job_status(db, interrupted) == "running"
    assert [statuses[name] for name in ("depth", "voice", "subtitles")] == [
        "done", "running", "pending",
    ]  # fmt: skip
    script_seconds = job_steps(db, interrupted)[0]["seconds"]

    resumed = Models()
    assert run_next(db, tmp_path, lambda _: fakes(resumed))

    assert (job_status(db, interrupted), job_status(db, queued)) == ("done", "queued")
    assert all(row["status"] == "done" for row in job_steps(db, interrupted))
    # Finished steps load no model; voice redoes only the scenes it had not spoken.
    assert set(resumed.calls) == {"voice", "transcriber", "motion"}
    assert resumed.calls["voice"] == SCENES - 2
    assert job_steps(db, interrupted)[0]["seconds"] == script_seconds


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
            lambda providers: replace(providers, llm=OllamaDown),
            "script",
            "Ollama is not running. Start it and press Retry.",
        ),
        (lambda providers: replace(providers, images=BrokenImages), "keyframes", UNEXPECTED),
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

    assert run_next(db, tmp_path, lambda _: providers)

    assert job_status(db, job_id) == "failed"
    rows = {row["name"]: row for row in job_steps(db, job_id)}
    assert rows[failed]["status"] == "failed"
    assert rows[failed]["error"] == error
    assert rows[failed]["seconds"] is not None
    assert rows["assemble"]["status"] == "pending"


def test_the_worker_builds_providers_from_the_job_choice(
    db: sqlite3.Connection, tmp_path: Path
) -> None:
    chosen: list[JobProviders] = []

    def providers(choice: JobProviders) -> Providers:
        chosen.append(choice)
        return replace(fakes(Models()), llm=OllamaDown)  # fails fast; only the choice matters

    default = store.create_job(db, TOPIC)
    eleven = store.create_job(db, TOPIC, JobProviders(voice="elevenlabs").model_dump_json())

    assert run_next(db, tmp_path, providers)
    assert run_next(db, tmp_path, providers)

    assert [choice.voice for choice in chosen] == ["kokoro", "elevenlabs"]
    assert job_status(db, default) == job_status(db, eleven) == "failed"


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

    assert store.claim(db) == ("a", "old topic", "{}")
