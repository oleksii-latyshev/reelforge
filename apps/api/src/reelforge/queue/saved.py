"""The workflows the user saved under a name, in the `saved_workflows` table of the job database."""

import sqlite3
import uuid

from reelforge.workflow.model import Draft, canonical, template

MAX_NAME = 100


class NameTakenError(Exception):
    """Another workflow has the name; the message says what to do."""


def list_saved(db: sqlite3.Connection) -> list[sqlite3.Row]:
    """Every saved workflow without its definition, the last changed first."""
    return db.execute(
        "SELECT id, name, updated_at FROM saved_workflows ORDER BY updated_at DESC, rowid DESC"
    ).fetchall()


def get_saved(db: sqlite3.Connection, saved_id: str) -> sqlite3.Row | None:
    row: sqlite3.Row | None = db.execute(
        "SELECT * FROM saved_workflows WHERE id = ?", (saved_id,)
    ).fetchone()
    return row


def add_saved(db: sqlite3.Connection, draft: Draft) -> str:
    """Save a new workflow; a taken name gets a number, so nothing saved is ever replaced."""
    saved_id = uuid.uuid4().hex[:12]
    with db:
        db.execute("BEGIN IMMEDIATE")  # two requests cannot pick the same free name
        draft.name = free_name(db, draft.name)
        db.execute(
            "INSERT INTO saved_workflows (id, name, definition) VALUES (?, ?, ?)",
            (saved_id, draft.name, canonical(draft)),
        )
    return saved_id


def replace_saved(db: sqlite3.Connection, saved_id: str, draft: Draft) -> bool:
    """Store a new version, also under a new name; False if there is no such workflow."""
    if draft.name.casefold() == template().name.casefold():
        raise NameTakenError(
            f"'{draft.name}' is the built-in workflow, which stays as it is. Choose another name."
        )
    try:
        with db:
            changed = db.execute(
                """
                UPDATE saved_workflows SET name = ?, definition = ?,
                    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                WHERE id = ?
                """,
                (draft.name, canonical(draft), saved_id),
            ).rowcount
    except sqlite3.IntegrityError:
        raise NameTakenError(
            f"Another workflow is called '{draft.name}'. Choose another name."
        ) from None
    return changed == 1


def delete_saved(db: sqlite3.Connection, saved_id: str) -> bool:
    with db:
        return db.execute("DELETE FROM saved_workflows WHERE id = ?", (saved_id,)).rowcount == 1


def free_name(db: sqlite3.Connection, name: str) -> str:
    """The name, or with the first free number after it: 'Reel 2'. The built-in name is taken."""
    taken = {str(row["name"]).casefold() for row in list_saved(db)}
    taken.add(template().name.casefold())
    number, free = 1, name
    while free.casefold() in taken:
        number += 1
        ending = f" {number}"
        free = name[: MAX_NAME - len(ending)] + ending
    return free
