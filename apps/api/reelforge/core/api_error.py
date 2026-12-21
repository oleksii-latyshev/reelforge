from http import HTTPStatus
from typing import Any, ClassVar, Literal

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

type ErrorCode = Literal[
    "saved_workflow_not_found",
    "workflow_name_taken",
    "workflow_not_keepable",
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


def register_api_errors(app: FastAPI) -> None:
    app.add_exception_handler(ReelforgeError, write_api_error)
