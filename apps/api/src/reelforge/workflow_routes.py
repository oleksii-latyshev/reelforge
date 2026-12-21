from fastapi import APIRouter, HTTPException, Request

from reelforge.workflow.model import Draft, WorkflowError
from reelforge.workflow.share import MAX_FILE_KB, TOO_LARGE, read_file


def workflow_routes() -> APIRouter:
    router = APIRouter(prefix="/api/workflows")

    @router.post("/import")
    async def import_file(request: Request) -> Draft:
        data = b""
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_FILE_KB * 1024:
                raise HTTPException(413, TOO_LARGE)
        try:
            return read_file(data)
        except WorkflowError as error:
            raise HTTPException(422, str(error)) from error

    return router
