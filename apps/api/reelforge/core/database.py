import sqlite3
from collections.abc import Callable
from pathlib import Path

type Connect = Callable[[], sqlite3.Connection]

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
        db.execute("BEGIN IMMEDIATE")
        columns = [row["name"] for row in db.execute("PRAGMA table_info(jobs)")]
        if "providers" not in columns:
            db.execute("ALTER TABLE jobs ADD COLUMN providers TEXT NOT NULL DEFAULT '{}'")
        if "workflow_id" not in columns:
            db.execute("ALTER TABLE jobs ADD COLUMN workflow_id TEXT REFERENCES workflows (id)")
        if "round" not in [row["name"] for row in db.execute("PRAGMA table_info(node_runs)")]:
            db.execute("ALTER TABLE node_runs ADD COLUMN round INTEGER")
        if db.execute("SELECT 1 FROM sqlite_master WHERE name = 'steps'").fetchone():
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
                columns = ", ".join(
                    row["name"] for row in db.execute(f"PRAGMA table_info({table})")
                )
                start = SCHEMA.index(f"CREATE TABLE IF NOT EXISTS {table} (")
                db.execute(
                    SCHEMA[start : SCHEMA.index(";", start)].replace(table, f"{table}_new", 1)
                )
                db.execute(
                    f"INSERT INTO {table}_new ({columns}) SELECT {columns} FROM {table}"  # noqa: S608
                )
                db.execute(f"DROP TABLE {table}")
                db.execute(f"ALTER TABLE {table}_new RENAME TO {table}")
    finally:
        db.execute("PRAGMA foreign_keys = ON")
