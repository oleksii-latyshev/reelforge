from fastapi import APIRouter, Request

from reelforge.core import error_responses
from reelforge.modules.workflows.contracts import NodeTypeModel, TemplateModel
from reelforge.modules.workflows.domain.check import WorkflowCheck
from reelforge.modules.workflows.domain.graph import Draft
from reelforge.modules.workflows.domain.limits import MAX_FILE_KB
from reelforge.modules.workflows.errors import WorkflowFileNotValidError, WorkflowFileTooLargeError
from reelforge.modules.workflows.service.catalog import node_types, templates
from reelforge.modules.workflows.service.check import check_workflow
from reelforge.modules.workflows.service.share import read_file


def workflow_routes() -> APIRouter:
    router = APIRouter(prefix="/api", tags=["workflows"])

    @router.get("/nodes")
    def nodes() -> list[NodeTypeModel]:
        return [NodeTypeModel.of(info) for info in node_types()]

    @router.get("/workflows/templates")
    def list_templates() -> list[TemplateModel]:
        return [TemplateModel(id=name, workflow=workflow) for name, workflow in templates()]

    @router.post("/workflows/check")
    def check(workflow: Draft) -> WorkflowCheck:
        return check_workflow(workflow)

    @router.post(
        "/workflows/import",
        responses=error_responses(WorkflowFileTooLargeError, WorkflowFileNotValidError),
    )
    async def import_file(request: Request) -> Draft:
        data = b""
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_FILE_KB * 1024:
                raise WorkflowFileTooLargeError
        return read_file(data)

    return router
