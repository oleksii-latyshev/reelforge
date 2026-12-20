"""Endpoints of saved and imported workflows: docs/architecture/overview.md › HTTP and SSE API."""

import sqlite3
from collections.abc import Callable
from contextlib import closing

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from reelforge.queue import saved
from reelforge.workflow.model import Draft, WorkflowError
from reelforge.workflow.share import MAX_FILE_KB, TOO_LARGE, keepable, read_file

GONE = "This workflow is not saved any more. Open another one."


class SavedSummary(BaseModel):
    id: str
    name: str
    updated_at: str


class SavedWorkflow(SavedSummary):
    workflow: Draft


def checked(draft: Draft) -> Draft:
    try:
        return keepable(draft)
    except WorkflowError as error:
        raise HTTPException(422, str(error)) from error


def workflow_routes(connect: Callable[[], sqlite3.Connection]) -> APIRouter:
    router = APIRouter(prefix="/api/workflows")

    def answer(db: sqlite3.Connection, saved_id: str) -> SavedWorkflow:
        row = saved.get_saved(db, saved_id)
        if row is None:
            raise HTTPException(404, GONE)
        workflow = Draft.model_validate_json(row["definition"])
        return SavedWorkflow(
            id=row["id"], name=row["name"], updated_at=row["updated_at"], workflow=workflow
        )

    @router.get("")
    def list_saved() -> list[SavedSummary]:
        with closing(connect()) as db:
            return [SavedSummary(**dict(row)) for row in saved.list_saved(db)]

    @router.post("", status_code=201)
    def add(draft: Draft) -> SavedWorkflow:
        """Save under a new id; a taken name gets a number."""
        with closing(connect()) as db:
            return answer(db, saved.add_saved(db, checked(draft)))

    @router.post("/import")
    async def import_file(request: Request) -> Draft:
        """Check an untrusted `workflow.json` and answer with the workflow; stores nothing."""
        data = b""
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_FILE_KB * 1024:
                raise HTTPException(413, TOO_LARGE)
        try:
            return read_file(data)
        except WorkflowError as error:
            raise HTTPException(422, str(error)) from error

    @router.get("/{saved_id}")
    def read(saved_id: str) -> SavedWorkflow:
        with closing(connect()) as db:
            return answer(db, saved_id)

    @router.put("/{saved_id}")
    def replace(saved_id: str, draft: Draft) -> SavedWorkflow:
        """Save a new version under the same id, or rename it."""
        with closing(connect()) as db:
            try:
                found = saved.replace_saved(db, saved_id, checked(draft))
            except saved.NameTakenError as error:
                raise HTTPException(409, str(error)) from error
            if not found:
                raise HTTPException(404, GONE)
            return answer(db, saved_id)

    @router.delete("/{saved_id}", status_code=204)
    def delete(saved_id: str) -> None:
        with closing(connect()) as db:
            if not saved.delete_saved(db, saved_id):
                raise HTTPException(404, GONE)

    return router
