import sqlite3
from pathlib import Path

from reelforge.core import connect
from reelforge.modules.jobs import ClaimedJob, SqliteJobStore, steps_of

STEPS = ("script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble")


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

    claimed = SqliteJobStore(lambda: connect(path)).claim()

    assert claimed == ClaimedJob(id="a", topic="old topic", providers="{}", definition=None)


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
    store = SqliteJobStore(lambda: connect(path))

    stored = store.find("a")

    assert stored is not None
    assert [(node.id, node.status) for node in stored.nodes] == [(name, "done") for name in STEPS]
    assert stored.definition is None
    with connect(path) as db:
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert "steps" not in tables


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

    store = SqliteJobStore(lambda: connect(path))
    store.wait_for_review("old", "script")

    stored = store.find("old")
    assert stored is not None
    assert (stored.record.topic, stored.record.status) == ("Octopuses", "waiting")
    assert [(s.id, s.status, s.seconds) for s in steps_of(stored.nodes)] == [
        ("script", "waiting", 25.5)
    ]
    with connect(path) as db:
        db.execute("DELETE FROM jobs WHERE id = 'old'")
    assert store.node_runs("old") == []
    assert connect(path)
