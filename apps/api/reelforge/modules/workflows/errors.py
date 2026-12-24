from http import HTTPStatus
from pathlib import Path
from typing import ClassVar

from reelforge.core import ErrorCode, ReelforgeError
from reelforge.modules.workflows.domain.limits import MAX_FILE_KB


class WorkflowError(Exception):
    pass


class WorkflowNotValidError(WorkflowError):
    def __init__(self, detail: str) -> None:
        super().__init__(f"The workflow is not valid: {detail}")


class WorkflowNotNamedError(WorkflowError):
    def __init__(self) -> None:
        super().__init__("The workflow has no name. Enter one and try again.")


class WorkflowTooBigError(WorkflowError):
    def __init__(self, limit: int, what: str) -> None:
        super().__init__(f"The workflow has more than {limit} {what}. Remove some.")


class StepUnknownError(WorkflowError):
    def __init__(self, node_type: str, node_id: str) -> None:
        super().__init__(
            f"This Reelforge has no step '{node_type}', used in the workflow as '{node_id}'. "
            "Update Reelforge, or replace the step where the workflow was made."
        )


class ModelUnknownError(WorkflowError):
    def __init__(self, provider: str, node_id: str) -> None:
        super().__init__(
            f"This Reelforge has no model '{provider}' for the step '{node_id}'. "
            "Update Reelforge, or choose another model where the workflow was made."
        )


class TopicMissingError(WorkflowError):
    def __init__(self, node_id: str) -> None:
        super().__init__(f"Node '{node_id}' has no topic. Pass a topic to run the workflow.")


class WorkflowFileError(ReelforgeError, WorkflowError):
    pass


class WorkflowFileTooLargeError(WorkflowFileError):
    code: ClassVar[ErrorCode] = "workflow_file_too_large"
    status: ClassVar[HTTPStatus] = HTTPStatus.REQUEST_ENTITY_TOO_LARGE

    def __init__(self) -> None:
        super().__init__(
            f"The file is larger than {MAX_FILE_KB} KB, so it is not a workflow. Choose another."
        )


class WorkflowFileNotValidError(WorkflowFileError):
    code: ClassVar[ErrorCode] = "workflow_file_not_valid"
    status: ClassVar[HTTPStatus] = HTTPStatus.UNPROCESSABLE_ENTITY


class JobError(Exception):
    pass


class JobScriptMissingError(JobError):
    def __init__(self, job_dir: Path, hint: str) -> None:
        super().__init__(f"{job_dir} has no script/script.json{hint}")


class SceneMissingError(JobError):
    def __init__(self, number: int, count: int) -> None:
        super().__init__(f"Scene {number} does not exist; the script has scenes 1 to {count}.")


class JobMetricsUnreadableError(JobError):
    def __init__(self) -> None:
        super().__init__(
            "The metrics.json file of this job is damaged, so its steps cannot be run again. "
            "Make a new video from the topic."
        )


class AwaitingReviewError(Exception):
    def __init__(self, node_id: str) -> None:
        super().__init__(f"Step '{node_id}' waits for the user to approve the script.")
        self.node_id = node_id
