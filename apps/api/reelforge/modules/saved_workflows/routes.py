from http import HTTPStatus

from fastapi import APIRouter

from reelforge.core import error_responses
from reelforge.modules.saved_workflows.contracts import SavedWorkflowBody, SavedWorkflowSummaryBody
from reelforge.modules.saved_workflows.errors import (
    SavedWorkflowNotFoundError,
    WorkflowNameTakenError,
    WorkflowNotKeepableError,
)
from reelforge.modules.saved_workflows.service import SavedWorkflowService
from reelforge.modules.workflows import Draft


def saved_workflow_routes(service: SavedWorkflowService) -> APIRouter:
    router = APIRouter(prefix="/api/workflows", tags=["saved workflows"])

    @router.get("")
    def list_saved() -> list[SavedWorkflowSummaryBody]:
        return [SavedWorkflowSummaryBody.of(summary) for summary in service.list_summaries()]

    @router.post(
        "", status_code=HTTPStatus.CREATED, responses=error_responses(WorkflowNotKeepableError)
    )
    def add_saved(draft: Draft) -> SavedWorkflowBody:
        return SavedWorkflowBody.of_saved(service.add(draft))

    @router.get("/{saved_id}", responses=error_responses(SavedWorkflowNotFoundError))
    def get_saved(saved_id: str) -> SavedWorkflowBody:
        return SavedWorkflowBody.of_saved(service.get(saved_id))

    @router.put(
        "/{saved_id}",
        responses=error_responses(
            SavedWorkflowNotFoundError, WorkflowNameTakenError, WorkflowNotKeepableError
        ),
    )
    def replace_saved(saved_id: str, draft: Draft) -> SavedWorkflowBody:
        return SavedWorkflowBody.of_saved(service.replace(saved_id, draft))

    @router.delete(
        "/{saved_id}",
        status_code=HTTPStatus.NO_CONTENT,
        responses=error_responses(SavedWorkflowNotFoundError),
    )
    def delete_saved(saved_id: str) -> None:
        service.delete(saved_id)

    return router
