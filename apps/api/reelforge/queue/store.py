"""The SQLite job queue: workflows, jobs (one run of a workflow each) and their node runs.

`workflows` holds what jobs ran and never changes; the user's named workflows are in
`saved_workflows` (`reelforge.modules.saved_workflows`), so editing or deleting one
leaves every job as it was.

Statuses follow docs/architecture/overview.md › Statuses. The API and the worker are separate
processes on one database file; WAL mode lets the API read while the worker writes. A database from
before workflows had a `steps` table; `connect` moves its rows to `node_runs` (a step's name is its
node's id in the `explainer-reel` template).
"""

import hashlib
import sqlite3
import uuid
from collections.abc import Iterable
from pathlib import Path
from typing import Literal

from reelforge.workflow.model import Workflow, canonical, order, template

SCHEMA = """
CREATE TABLE IF NOT EXISTS workflows (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    definition TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS saved_workflows (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    definition TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    providers TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'waiting', 'done', 'failed')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    -- NULL: a job from before workflows, which runs the `explainer-reel` template.
    workflow_id TEXT REFERENCES workflows (id)
);
CREATE TABLE IF NOT EXISTS node_runs (
    job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    node_id TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'waiting', 'done', 'failed', 'skipped')),
    scenes_done INTEGER NOT NULL DEFAULT 0,
    scenes_total INTEGER,
    seconds REAL,
    peak_memory_mb INTEGER,
    error TEXT,
    -- A loop's writer and critic: the round they are in, or how many they ran once it ended.
    round INTEGER,
    PRIMARY KEY (job_id, node_id)
);
"""


def connect(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(SCHEMA)
    with db:
        # The API and the worker open the database at the same time: the write lock, taken before
        # the schema is read, makes one of them migrate and the other see the result.
        db.execute("BEGIN IMMEDIATE")
        columns = [row["name"] for row in db.execute("PRAGMA table_info(jobs)")]
        if "providers" not in columns:
            db.execute("ALTER TABLE jobs ADD COLUMN providers TEXT NOT NULL DEFAULT '{}'")
        if "workflow_id" not in columns:
            # NULL: a job from before workflows, which runs the `explainer-reel` template.
            db.execute("ALTER TABLE jobs ADD COLUMN workflow_id TEXT REFERENCES workflows (id)")
        if "round" not in [row["name"] for row in db.execute("PRAGMA table_info(node_runs)")]:
            db.execute("ALTER TABLE node_runs ADD COLUMN round INTEGER")
        if db.execute("SELECT 1 FROM sqlite_master WHERE name = 'steps'").fetchone():
            # Position 0 is the template's `topic` node, which the worker adds when it runs the job.
            db.execute(
                """
                INSERT OR IGNORE INTO node_runs (job_id, position, node_id, type, status,
                    scenes_done, scenes_total, seconds, peak_memory_mb, error)
                SELECT job_id, position + 1, name, name, status, scenes_done, scenes_total,
                    seconds, peak_memory_mb, error
                FROM steps
                """
            )
            db.execute("DROP TABLE steps")
    allow_waiting(db)
    return db


def allow_waiting(db: sqlite3.Connection) -> None:
    """Give a database from before the review step the `waiting` status.

    SQLite cannot change a CHECK constraint, so each table is copied into one created from SCHEMA.
    Foreign keys are off meanwhile, so dropping `jobs` keeps the node runs that refer to it.
    """
    db.execute("PRAGMA foreign_keys = OFF")
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            for table in ("jobs", "node_runs"):
                (sql,) = db.execute(
                    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)
                ).fetchone()
                if "'waiting'" in sql:
                    continue
                # The columns are SCHEMA's: the migrations above have added the missing ones.
                columns = ", ".join(
                    row["name"] for row in db.execute(f"PRAGMA table_info({table})")
                )
                start = SCHEMA.index(f"CREATE TABLE IF NOT EXISTS {table} (")
                db.execute(
                    SCHEMA[start : SCHEMA.index(";", start)].replace(table, f"{table}_new", 1)
                )
                db.execute(f"INSERT INTO {table}_new ({columns}) SELECT {columns} FROM {table}")
                db.execute(f"DROP TABLE {table}")
                db.execute(f"ALTER TABLE {table}_new RENAME TO {table}")
    finally:
        db.execute("PRAGMA foreign_keys = ON")


def save_workflow(db: sqlite3.Connection, workflow: Workflow) -> str:
    """Store a workflow once; its id is a hash of its JSON, so equal workflows share a row."""
    definition = canonical(workflow)
    workflow_id = hashlib.sha256(definition.encode()).hexdigest()[:12]
    with db:
        db.execute(
            "INSERT OR IGNORE INTO workflows (id, name, definition) VALUES (?, ?, ?)",
            (workflow_id, workflow.name, definition),
        )
    return workflow_id


def create_job(
    db: sqlite3.Connection, topic: str, providers: str = "{}", workflow: Workflow | None = None
) -> str:
    """Queue a job with all its nodes `pending`; return its id.

    `providers` is the JSON of the job's `reelforge.cli.JobProviders`; `{}` means the defaults.
    `workflow` defaults to the `explainer-reel` template.
    """
    workflow = workflow or template()
    workflow_id = save_workflow(db, workflow)
    job_id = uuid.uuid4().hex[:12]
    with db:
        db.execute(
            "INSERT INTO jobs (id, topic, providers, workflow_id) VALUES (?, ?, ?, ?)",
            (job_id, topic, providers, workflow_id),
        )
    add_nodes(db, job_id, workflow)
    return job_id


def add_nodes(db: sqlite3.Connection, job_id: str, workflow: Workflow) -> None:
    """Give the job a `pending` row for every node it does not have yet, in scheduler order."""
    with db:
        db.executemany(
            "INSERT OR IGNORE INTO node_runs (job_id, position, node_id, type) VALUES (?, ?, ?, ?)",
            [
                (job_id, position, node.id, node.type)
                for position, node in enumerate(order(workflow))
            ],
        )


def claim(db: sqlite3.Connection) -> sqlite3.Row | None:
    """Set the next job `running`; return its id, topic, providers JSON and workflow definition.

    A job still `running` comes first: with one worker it is the job a stopped worker left
    unfinished. Otherwise the oldest `queued` job. `definition` is NULL for a job from before
    workflows.
    """
    with db:
        row = db.execute(
            """
            UPDATE jobs SET status = 'running' WHERE id = (
                SELECT id FROM jobs WHERE status IN ('running', 'queued')
                ORDER BY status = 'queued', created_at, rowid LIMIT 1
            )
            RETURNING id, topic, providers, workflow_id
            """
        ).fetchone()
    if row is None:
        return None
    claimed: sqlite3.Row = db.execute(
        """
        SELECT jobs.id, topic, providers, definition FROM jobs
        LEFT JOIN workflows ON workflows.id = jobs.workflow_id WHERE jobs.id = ?
        """,
        (row["id"],),
    ).fetchone()
    return claimed


def update_node(
    db: sqlite3.Connection, job_id: str, node_id: str, **fields: str | int | float | None
) -> None:
    """Set columns of one node run; the column names come from code, never from a request."""
    columns = ", ".join(f"{column} = ?" for column in fields)
    with db:
        db.execute(
            f"UPDATE node_runs SET {columns} WHERE job_id = ? AND node_id = ?",
            (*fields.values(), job_id, node_id),
        )


def set_scenes_total(
    db: sqlite3.Connection, job_id: str, node_ids: Iterable[str], total: int
) -> None:
    with db:
        db.executemany(
            "UPDATE node_runs SET scenes_total = ? WHERE job_id = ? AND node_id = ?",
            [(total, job_id, node_id) for node_id in node_ids],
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


def get_nodes(db: sqlite3.Connection, job_id: str) -> list[sqlite3.Row]:
    return db.execute(
        "SELECT * FROM node_runs WHERE job_id = ? ORDER BY position", (job_id,)
    ).fetchall()


def get_steps(db: sqlite3.Connection, job_id: str) -> list[sqlite3.Row]:
    """The node runs a job shows as steps: every node but the topic input, named by node id."""
    return db.execute(
        """
        SELECT node_id AS name, status, scenes_done, scenes_total, seconds, peak_memory_mb, error,
            round
        FROM node_runs WHERE job_id = ? AND type != 'topic' ORDER BY position
        """,
        (job_id,),
    ).fetchall()


def wait_for_review(db: sqlite3.Connection, job_id: str, node_id: str) -> None:
    """Stop a running job at a review: the job and the review `waiting`."""
    with db:
        db.execute(
            "UPDATE node_runs SET status = 'waiting' WHERE job_id = ? AND node_id = ?",
            (job_id, node_id),
        )
        db.execute("UPDATE jobs SET status = 'waiting' WHERE id = ?", (job_id,))


def approve_review(db: sqlite3.Connection, job_id: str) -> bool:
    """Queue a `waiting` job again with its review `pending`; False if it is not waiting."""
    with db:
        changed = db.execute(
            "UPDATE jobs SET status = 'queued' WHERE id = ? AND status = 'waiting'", (job_id,)
        ).rowcount
        if changed:
            db.execute(
                "UPDATE node_runs SET status = 'pending' WHERE job_id = ? AND status = 'waiting'",
                (job_id,),
            )
    return changed == 1


def retry_job(db: sqlite3.Connection, job_id: str) -> bool:
    """Queue a `failed` job again with its failed node `pending`; False if it is not failed."""
    with db:
        changed = db.execute(
            "UPDATE jobs SET status = 'queued' WHERE id = ? AND status = 'failed'", (job_id,)
        ).rowcount
        if changed:
            db.execute(
                """
                UPDATE node_runs SET status = 'pending', scenes_done = 0, seconds = NULL,
                    peak_memory_mb = NULL, error = NULL
                WHERE job_id = ? AND status = 'failed'
                """,
                (job_id,),
            )
    return changed == 1


def regenerate_job(db: sqlite3.Connection, job_id: str, node_ids: Iterable[str]) -> bool:
    """Queue a `done` or `failed` job to redraw a scene; False if it is neither.

    The nodes in `node_ids` (those after the script) become `pending`, as `retry_job` does for a
    failed node; the worker marks the ones the cache still shows finished.
    """
    redone = list(node_ids)
    with db:
        changed = db.execute(
            "UPDATE jobs SET status = 'queued' WHERE id = ? AND status IN ('done', 'failed')",
            (job_id,),
        ).rowcount
        if changed:
            db.execute(
                f"""
                UPDATE node_runs SET status = 'pending', scenes_done = 0, seconds = NULL,
                    peak_memory_mb = NULL, error = NULL
                WHERE job_id = ? AND node_id IN ({", ".join("?" * len(redone))})
                """,
                (job_id, *redone),
            )
    return changed == 1


def get_workflow(db: sqlite3.Connection, job_id: str) -> str | None:
    """The job's workflow definition; None for a job from before workflows (the template)."""
    row = db.execute(
        "SELECT definition FROM jobs JOIN workflows ON workflows.id = jobs.workflow_id "
        "WHERE jobs.id = ?",
        (job_id,),
    ).fetchone()
    return None if row is None else str(row["definition"])
