import hashlib
import sqlite3
import uuid
from collections.abc import Iterable
from contextlib import closing
from typing import Literal, Unpack

from reelforge.core import Connect
from reelforge.modules.jobs.domain import ClaimedJob, JobRecord, NodeRun, StoredJob
from reelforge.modules.jobs.ports import NodeUpdate
from reelforge.modules.workflows import Workflow, canonical, order, template

JOB_ID_LENGTH = 12
WORKFLOW_ID_LENGTH = 12
UPDATE_NODE_FIELD = {
    "status": "UPDATE node_runs SET status = ? WHERE job_id = ? AND node_id = ?",
    "scenes_done": "UPDATE node_runs SET scenes_done = ? WHERE job_id = ? AND node_id = ?",
    "seconds": "UPDATE node_runs SET seconds = ? WHERE job_id = ? AND node_id = ?",
    "peak_memory_mb": "UPDATE node_runs SET peak_memory_mb = ? WHERE job_id = ? AND node_id = ?",
    "error": "UPDATE node_runs SET error = ? WHERE job_id = ? AND node_id = ?",
    "round": "UPDATE node_runs SET round = ? WHERE job_id = ? AND node_id = ?",
}
RESET_NODE = (
    "UPDATE node_runs SET status = 'pending', scenes_done = 0, seconds = NULL, "
    "peak_memory_mb = NULL, error = NULL, round = NULL WHERE job_id = ? AND "
)


def record_of(row: sqlite3.Row) -> JobRecord:
    return JobRecord(
        id=row["id"],
        topic=row["topic"],
        status=row["status"],
        created_at=row["created_at"],
        providers=row["providers"],
    )


def node_run_of(row: sqlite3.Row) -> NodeRun:
    return NodeRun(
        id=row["node_id"],
        type=row["type"],
        status=row["status"],
        scenes_done=row["scenes_done"],
        scenes_total=row["scenes_total"],
        seconds=row["seconds"],
        peak_memory_mb=row["peak_memory_mb"],
        error=row["error"],
        round=row["round"],
    )


def read_nodes(db: sqlite3.Connection, job_id: str) -> list[NodeRun]:
    rows = db.execute("SELECT * FROM node_runs WHERE job_id = ? ORDER BY position", (job_id,))
    return [node_run_of(row) for row in rows]


def stored_job_of(db: sqlite3.Connection, row: sqlite3.Row) -> StoredJob:
    return StoredJob(
        record=record_of(row), nodes=read_nodes(db, row["id"]), definition=row["definition"]
    )


def insert_workflow(db: sqlite3.Connection, workflow: Workflow) -> str:
    definition = canonical(workflow)
    workflow_id = hashlib.sha256(definition.encode()).hexdigest()[:WORKFLOW_ID_LENGTH]
    db.execute(
        "INSERT OR IGNORE INTO workflows (id, name, definition) VALUES (?, ?, ?)",
        (workflow_id, workflow.name, definition),
    )
    return workflow_id


def insert_nodes(db: sqlite3.Connection, job_id: str, workflow: Workflow) -> None:
    db.executemany(
        "INSERT OR IGNORE INTO node_runs (job_id, position, node_id, type) VALUES (?, ?, ?, ?)",
        [(job_id, position, node.id, node.type) for position, node in enumerate(order(workflow))],
    )


class SqliteJobStore:
    def __init__(self, connect: Connect) -> None:
        self._connect = connect

    def create(self, topic: str, providers: str, workflow: Workflow | None) -> str:
        return self.create_batch([topic], providers, workflow)[0]

    def create_batch(
        self, topics: Iterable[str], providers: str, workflow: Workflow | None
    ) -> list[str]:
        chosen = workflow or template()
        job_ids = []
        with closing(self._connect()) as db, db:
            workflow_id = insert_workflow(db, chosen)
            for topic in topics:
                job_id = uuid.uuid4().hex[:JOB_ID_LENGTH]
                db.execute(
                    "INSERT INTO jobs (id, topic, providers, workflow_id) VALUES (?, ?, ?, ?)",
                    (job_id, topic, providers, workflow_id),
                )
                insert_nodes(db, job_id, chosen)
                job_ids.append(job_id)
        return job_ids

    def find(self, job_id: str) -> StoredJob | None:
        with closing(self._connect()) as db:
            row = db.execute(
                "SELECT jobs.*, definition FROM jobs "
                "LEFT JOIN workflows ON workflows.id = jobs.workflow_id WHERE jobs.id = ?",
                (job_id,),
            ).fetchone()
            return None if row is None else stored_job_of(db, row)

    def list_recent(self, limit: int) -> list[StoredJob]:
        with closing(self._connect()) as db:
            rows = db.execute(
                "SELECT jobs.*, definition FROM jobs "
                "LEFT JOIN workflows ON workflows.id = jobs.workflow_id "
                "ORDER BY created_at DESC, jobs.rowid DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [stored_job_of(db, row) for row in rows]

    def node_runs(self, job_id: str) -> list[NodeRun]:
        with closing(self._connect()) as db:
            return read_nodes(db, job_id)

    def retry(self, job_id: str) -> bool:
        with closing(self._connect()) as db, db:
            changed = db.execute(
                "UPDATE jobs SET status = 'queued' WHERE id = ? AND status = 'failed'", (job_id,)
            ).rowcount
            if changed:
                db.execute(RESET_NODE + "status = 'failed'", (job_id,))
        return changed == 1

    def approve_review(self, job_id: str) -> bool:
        with closing(self._connect()) as db, db:
            changed = db.execute(
                "UPDATE jobs SET status = 'queued' WHERE id = ? AND status = 'waiting'",
                (job_id,),
            ).rowcount
            if changed:
                db.execute(
                    "UPDATE node_runs SET status = 'pending' "
                    "WHERE job_id = ? AND status = 'waiting'",
                    (job_id,),
                )
        return changed == 1

    def requeue(self, job_id: str, node_ids: Iterable[str]) -> bool:
        with closing(self._connect()) as db, db:
            changed = db.execute(
                "UPDATE jobs SET status = 'queued' WHERE id = ? AND status IN ('done', 'failed')",
                (job_id,),
            ).rowcount
            if changed:
                db.execute(RESET_NODE + "status = 'failed'", (job_id,))
                db.executemany(RESET_NODE + "node_id = ?", [(job_id, node) for node in node_ids])
        return changed == 1

    def claim(self) -> ClaimedJob | None:
        with closing(self._connect()) as db:
            with db:
                row = db.execute(
                    "UPDATE jobs SET status = 'running' WHERE id = ("
                    "SELECT id FROM jobs WHERE status IN ('running', 'queued') "
                    "ORDER BY status = 'queued', created_at, rowid LIMIT 1) RETURNING id"
                ).fetchone()
            if row is None:
                return None
            claimed = db.execute(
                "SELECT jobs.id, topic, providers, definition FROM jobs "
                "LEFT JOIN workflows ON workflows.id = jobs.workflow_id WHERE jobs.id = ?",
                (row["id"],),
            ).fetchone()
        return ClaimedJob(
            id=claimed["id"],
            topic=claimed["topic"],
            providers=claimed["providers"],
            definition=claimed["definition"],
        )

    def add_nodes(self, job_id: str, workflow: Workflow) -> None:
        with closing(self._connect()) as db, db:
            insert_nodes(db, job_id, workflow)

    def update_node(self, job_id: str, node_id: str, **fields: Unpack[NodeUpdate]) -> None:
        with closing(self._connect()) as db, db:
            for column, value in fields.items():
                db.execute(UPDATE_NODE_FIELD[column], (value, job_id, node_id))

    def set_scenes_total(self, job_id: str, node_ids: Iterable[str], total: int) -> None:
        with closing(self._connect()) as db, db:
            db.executemany(
                "UPDATE node_runs SET scenes_total = ? WHERE job_id = ? AND node_id = ?",
                [(total, job_id, node_id) for node_id in node_ids],
            )

    def wait_for_review(self, job_id: str, node_id: str) -> None:
        with closing(self._connect()) as db, db:
            db.execute(
                "UPDATE node_runs SET status = 'waiting' WHERE job_id = ? AND node_id = ?",
                (job_id, node_id),
            )
            db.execute("UPDATE jobs SET status = 'waiting' WHERE id = ?", (job_id,))

    def finish(self, job_id: str, status: Literal["done", "failed"]) -> None:
        with closing(self._connect()) as db, db:
            db.execute("UPDATE jobs SET status = ? WHERE id = ?", (status, job_id))
