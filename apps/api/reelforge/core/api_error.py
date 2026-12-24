from http import HTTPStatus
from typing import Any, ClassVar, Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

type ErrorCode = Literal[
    "saved_workflow_not_found",
    "workflow_name_taken",
    "workflow_not_keepable",
    "request_not_valid",
    "job_not_found",
    "job_workflow_not_valid",
    "job_workflow_unavailable",
    "elevenlabs_key_missing",
    "job_not_retryable",
    "job_not_awaiting_review",
    "job_still_running",
    "job_has_no_script",
    "job_script_unavailable",
    "job_metrics_unavailable",
    "scene_not_found",
    "step_not_found",
    "job_file_not_found",
    "workflow_file_too_large",
    "workflow_file_not_valid",
]


class ApiError(BaseModel):
    code: ErrorCode
    message: str


class ReelforgeError(Exception):
    code: ClassVar[ErrorCode]
    status: ClassVar[HTTPStatus]

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def error_responses(*errors: type[ReelforgeError]) -> dict[int | str, dict[str, Any]]:
    return {int(error.status): {"model": ApiError} for error in errors}


def write_api_error(_request: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, ReelforgeError):
        raise error
    body = ApiError(code=error.code, message=error.message)
    return JSONResponse(body.model_dump(), status_code=error.status)


def request_not_valid_message(error: RequestValidationError) -> str:
    first = error.errors()[0]
    if first["type"] == "value_error":
        return str(first["ctx"]["error"])
    where = ".".join(str(part) for part in first["loc"][1:]) or "body"
    return f"The request is not valid ({where}: {first['msg']}). Check it and try again."


def write_invalid_request(_request: Request, error: Exception) -> JSONResponse:
    if not isinstance(error, RequestValidationError):
        raise error
    body = ApiError(code="request_not_valid", message=request_not_valid_message(error))
    return JSONResponse(body.model_dump(), status_code=HTTPStatus.UNPROCESSABLE_ENTITY)


def register_api_errors(app: FastAPI) -> None:
    app.add_exception_handler(ReelforgeError, write_api_error)
    app.add_exception_handler(RequestValidationError, write_invalid_request)
