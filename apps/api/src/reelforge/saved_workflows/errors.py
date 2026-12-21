from http import HTTPStatus
from typing import ClassVar

from reelforge.core import ErrorCode, ReelforgeError


class SavedWorkflowError(ReelforgeError):
    pass


class SavedWorkflowNotFoundError(SavedWorkflowError):
    code: ClassVar[ErrorCode] = "saved_workflow_not_found"
    status: ClassVar[HTTPStatus] = HTTPStatus.NOT_FOUND

    def __init__(self, saved_id: str) -> None:
        super().__init__("This workflow is not saved any more. Open another one.")
        self.saved_id = saved_id


class WorkflowNameTakenError(SavedWorkflowError):
    code: ClassVar[ErrorCode] = "workflow_name_taken"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT

    def __init__(self, name: str, *, is_built_in: bool) -> None:
        reason = (
            f"'{name}' is the built-in workflow, which stays as it is."
            if is_built_in
            else f"Another workflow is called '{name}'."
        )
        super().__init__(f"{reason} Choose another name.")
        self.name = name


class WorkflowNotKeepableError(SavedWorkflowError):
    code: ClassVar[ErrorCode] = "workflow_not_keepable"
    status: ClassVar[HTTPStatus] = HTTPStatus.UNPROCESSABLE_ENTITY
