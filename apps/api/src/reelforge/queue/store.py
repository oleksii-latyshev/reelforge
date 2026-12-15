"""The SQLite job queue: jobs and their steps, written by the API and the worker.

Statuses follow docs/architecture/overview.md › Statuses. The API (#11) and the worker are separate
processes on one database file; WAL mode lets the API read while the worker writes.
"""

import sqlite3
import uuid
from pathlib import Path
from typing import Literal

# Pipeline order, as `reelforge.cli.steps` runs them (a test keeps the two in step).
STEPS = ("script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble")
# Steps that process every scene; `script` and `assemble` have no scene count.
SCENE_STEPS = ("keyframes", "depth", "voice", "subtitles", "motion")

SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    providers TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'done', 'failed')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS steps (
    job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'done', 'failed', 'skipped')),
    scenes_done INTEGER NOT NULL DEFAULT 0,
    scenes_total INTEGER,
    seconds REAL,
    peak_memory_mb INTEGER,
    error TEXT,
    PRIMARY KEY (job_id, name)
);
"""


def connect(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(SCHEMA)
    if "providers" not in [row["name"] for row in db.execute("PRAGMA table_info(jobs)")]:
        db.execute("ALTER TABLE jobs ADD COLUMN providers TEXT NOT NULL DEFAULT '{}'")
    return db


def create_job(db: sqlite3.Connection, topic: str, providers: str = "{}") -> str:
    """Queue a job with all its steps `pending`; return its id.

    `providers` is the JSON of the job's `reelforge.cli.JobProviders`; `{}` means the defaults.
    """
    job_id = uuid.uuid4().hex[:12]
    with db:
        db.execute(
            "INSERT INTO jobs (id, topic, providers) VALUES (?, ?, ?)", (job_id, topic, providers)
        )
        db.executemany(
            "INSERT INTO steps (job_id, position, name) VALUES (?, ?, ?)",
            [(job_id, position, name) for position, name in enumerate(STEPS)],
        )
    return job_id


def claim(db: sqlite3.Connection) -> tuple[str, str, str] | None:
    """Set the next job `running`; return its id, topic and providers JSON, or None if none waits.

    A job still `running` comes first: with one worker it is the job a stopped worker left
    unfinished. Otherwise the oldest `queued` job.
    """
    with db:
        row = db.execute(
            """
            UPDATE jobs SET status = 'running' WHERE id = (
                SELECT id FROM jobs WHERE status IN ('running', 'queued')
                ORDER BY status = 'queued', created_at, rowid LIMIT 1
            )
            RETURNING id, topic, providers
            """
        ).fetchone()
    return None if row is None else (row["id"], row["topic"], row["providers"])


def update_step(
    db: sqlite3.Connection, job_id: str, name: str, **fields: str | int | float | None
) -> None:
    """Set columns of one step; the column names come from code, never from a request."""
    columns = ", ".join(f"{column} = ?" for column in fields)
    with db:
        db.execute(
            f"UPDATE steps SET {columns} WHERE job_id = ? AND name = ?",
            (*fields.values(), job_id, name),
        )


def set_scenes_total(db: sqlite3.Connection, job_id: str, total: int) -> None:
    with db:
        db.executemany(
            "UPDATE steps SET scenes_total = ? WHERE job_id = ? AND name = ?",
            [(total, job_id, name) for name in SCENE_STEPS],
        )


def finish_job(db: sqlite3.Connection, job_id: str, status: Literal["done", "failed"]) -> None:
    with db:
        db.execute("UPDATE jobs SET status = ? WHERE id = ?", (status, job_id))


def get_job(db: sqlite3.Connection, job_id: str) -> sqlite3.Row | None:
    row: sqlite3.Row | None = db.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    return row


def list_jobs(db: sqlite3.Connection, limit: int) -> list[sqlite3.Row]:
    """The newest `limit` jobs, newest first."""
    return db.execute(
        "SELECT * FROM jobs ORDER BY created_at DESC, rowid DESC LIMIT ?", (limit,)
    ).fetchall()


def get_steps(db: sqlite3.Connection, job_id: str) -> list[sqlite3.Row]:
    return db.execute(
        "SELECT * FROM steps WHERE job_id = ? ORDER BY position", (job_id,)
    ).fetchall()


def retry_job(db: sqlite3.Connection, job_id: str) -> bool:
    """Queue a `failed` job again with its failed step `pending`; False if it is not failed."""
    with db:
        changed = db.execute(
            "UPDATE jobs SET status = 'queued' WHERE id = ? AND status = 'failed'", (job_id,)
        ).rowcount
        if changed:
            db.execute(
                """
                UPDATE steps SET status = 'pending', scenes_done = 0, seconds = NULL,
                    peak_memory_mb = NULL, error = NULL
                WHERE job_id = ? AND status = 'failed'
                """,
                (job_id,),
            )
    return changed == 1


def regenerate_job(db: sqlite3.Connection, job_id: str) -> bool:
    """Queue a `done` or `failed` job to redraw a scene; False if it is neither.

    The steps from `keyframes` on become `pending`, as `retry_job` does for a failed step; the
    worker marks the ones the folder still shows finished.
    """
    with db:
        changed = db.execute(
            "UPDATE jobs SET status = 'queued' WHERE id = ? AND status IN ('done', 'failed')",
            (job_id,),
        ).rowcount
        if changed:
            redone = STEPS[STEPS.index("keyframes") :]
            db.execute(
                f"""
                UPDATE steps SET status = 'pending', scenes_done = 0, seconds = NULL,
                    peak_memory_mb = NULL, error = NULL
                WHERE job_id = ? AND name IN ({", ".join("?" * len(redone))})
                """,
                (job_id, *redone),
            )
    return changed == 1
