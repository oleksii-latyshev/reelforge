from http import HTTPStatus
from typing import ClassVar

from reelforge.core import ErrorCode, ReelforgeError

STILL_RUNNING = "The video is still being made. Wait until it finishes, then try again."


class JobsError(ReelforgeError):
    pass


class JobNotFoundError(JobsError):
    code: ClassVar[ErrorCode] = "job_not_found"
    status: ClassVar[HTTPStatus] = HTTPStatus.NOT_FOUND

    def __init__(self, job_id: str) -> None:
        super().__init__("This job does not exist. Check the link or start a new video.")
        self.job_id = job_id


class JobWorkflowNotValidError(JobsError):
    code: ClassVar[ErrorCode] = "job_workflow_not_valid"
    status: ClassVar[HTTPStatus] = HTTPStatus.UNPROCESSABLE_ENTITY


class ElevenLabsKeyMissingError(JobsError):
    code: ClassVar[ErrorCode] = "elevenlabs_key_missing"
    status: ClassVar[HTTPStatus] = HTTPStatus.UNPROCESSABLE_ENTITY

    def __init__(self, key_variable: str) -> None:
        super().__init__(
            f"{key_variable} is not set, so the ElevenLabs voice is unavailable. "
            "Set the key or choose the kokoro voice."
        )


class JobWorkflowUnavailableError(JobsError):
    code: ClassVar[ErrorCode] = "job_workflow_unavailable"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT


class JobNotRetryableError(JobsError):
    code: ClassVar[ErrorCode] = "job_not_retryable"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT

    def __init__(self) -> None:
        super().__init__("Only a failed job can be retried.")


class JobNotAwaitingReviewError(JobsError):
    code: ClassVar[ErrorCode] = "job_not_awaiting_review"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT

    def __init__(self) -> None:
        super().__init__("Only a job that waits for a review can be approved.")


class JobStillRunningError(JobsError):
    code: ClassVar[ErrorCode] = "job_still_running"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT

    def __init__(self, message: str = STILL_RUNNING) -> None:
        super().__init__(message)


class JobHasNoScriptError(JobsError):
    code: ClassVar[ErrorCode] = "job_has_no_script"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT

    def __init__(self) -> None:
        super().__init__(
            "This job has no script yet, so there is no scene to regenerate. Press Retry."
        )


class JobScriptUnavailableError(JobsError):
    code: ClassVar[ErrorCode] = "job_script_unavailable"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT


class JobMetricsUnavailableError(JobsError):
    code: ClassVar[ErrorCode] = "job_metrics_unavailable"
    status: ClassVar[HTTPStatus] = HTTPStatus.CONFLICT


class SceneNotFoundError(JobsError):
    code: ClassVar[ErrorCode] = "scene_not_found"
    status: ClassVar[HTTPStatus] = HTTPStatus.NOT_FOUND

    def __init__(self, scenes: int) -> None:
        super().__init__(f"This scene does not exist; the job has scenes 1 to {scenes}.")


class StepNotFoundError(JobsError):
    code: ClassVar[ErrorCode] = "step_not_found"
    status: ClassVar[HTTPStatus] = HTTPStatus.NOT_FOUND

    def __init__(self, name: str) -> None:
        super().__init__("This step is not in the job's workflow. Reload the page and try again.")
        self.name = name


class JobFileNotFoundError(JobsError):
    code: ClassVar[ErrorCode] = "job_file_not_found"
    status: ClassVar[HTTPStatus] = HTTPStatus.NOT_FOUND

    def __init__(self) -> None:
        super().__init__("This file does not exist.")
