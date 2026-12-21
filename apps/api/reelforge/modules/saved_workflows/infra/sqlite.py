import sqlite3
import uuid
from collections.abc import Callable
from contextlib import closing

from reelforge.modules.saved_workflows.domain import SavedSummary, SavedWorkflow
from reelforge.modules.saved_workflows.errors import WorkflowNameTakenError
from reelforge.modules.saved_workflows.ports import NameFromTaken
from reelforge.workflow.model import Draft, canonical

type Connect = Callable[[], sqlite3.Connection]

SAVED_ID_LENGTH = 12


def summary_of(row: sqlite3.Row) -> SavedSummary:
    return SavedSummary(id=row["id"], name=row["name"], updated_at=row["updated_at"])


def taken_names(db: sqlite3.Connection) -> frozenset[str]:
    return frozenset(str(row["name"]) for row in db.execute("SELECT name FROM saved_workflows"))


def lock_for_writing(db: sqlite3.Connection) -> None:
    db.execute("BEGIN IMMEDIATE")


class SqliteSavedWorkflowStore:
    def __init__(self, connect: Connect) -> None:
        self._connect = connect

    def list_summaries(self) -> list[SavedSummary]:
        with closing(self._connect()) as db:
            rows = db.execute(
                "SELECT id, name, updated_at FROM saved_workflows "
                "ORDER BY updated_at DESC, rowid DESC"
            ).fetchall()
        return [summary_of(row) for row in rows]

    def find(self, saved_id: str) -> SavedWorkflow | None:
        with closing(self._connect()) as db:
            row = db.execute("SELECT * FROM saved_workflows WHERE id = ?", (saved_id,)).fetchone()
        if row is None:
            return None
        workflow = Draft.model_validate_json(row["definition"])
        return SavedWorkflow(summary=summary_of(row), workflow=workflow)

    def add(self, draft: Draft, name_from_taken: NameFromTaken) -> str:
        saved_id = uuid.uuid4().hex[:SAVED_ID_LENGTH]
        with closing(self._connect()) as db, db:
            lock_for_writing(db)
            named = draft.model_copy(update={"name": name_from_taken(taken_names(db))})
            db.execute(
                "INSERT INTO saved_workflows (id, name, definition) VALUES (?, ?, ?)",
                (saved_id, named.name, canonical(named)),
            )
        return saved_id

    def replace(self, saved_id: str, draft: Draft) -> bool:
        try:
            with closing(self._connect()) as db, db:
                changed = db.execute(
                    "UPDATE saved_workflows SET name = ?, definition = ?, "
                    "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
                    (draft.name, canonical(draft), saved_id),
                ).rowcount
        except sqlite3.IntegrityError as error:
            raise WorkflowNameTakenError(draft.name, is_built_in=False) from error
        return changed == 1

    def delete(self, saved_id: str) -> bool:
        with closing(self._connect()) as db, db:
            deleted = db.execute("DELETE FROM saved_workflows WHERE id = ?", (saved_id,)).rowcount
        return deleted == 1
