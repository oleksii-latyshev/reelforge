from collections.abc import AsyncIterator
from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from fastapi.sse import EventSourceResponse, ServerSentEvent

from reelforge.core import error_responses
from reelforge.modules.jobs import domain
from reelforge.modules.jobs.contracts import (
    BatchRequest,
    JobModel,
    JobRequest,
    JobState,
    JobSummary,
    NodeModel,
    RegenerateRequest,
    SceneModel,
    StepModel,
)
from reelforge.modules.jobs.errors import (
    ElevenLabsKeyMissingError,
    JobFileNotFoundError,
    JobHasNoScriptError,
    JobMetricsUnavailableError,
    JobNotAwaitingReviewError,
    JobNotFoundError,
    JobNotRetryableError,
    JobScriptUnavailableError,
    JobStillRunningError,
    JobWorkflowNotValidError,
    JobWorkflowUnavailableError,
    SceneNotFoundError,
    StepNotFoundError,
)
from reelforge.modules.jobs.service import JobService
from reelforge.modules.workflows import Workflow

MAX_LIST = 100
DEFAULT_LIST = 20
NO_CACHE = {"Cache-Control": "no-cache"}


def server_sent(event: domain.StreamEvent) -> ServerSentEvent:
    match event.data:
        case domain.NodeRun() as run if event.name == "step":
            return ServerSentEvent(data=StepModel.of(run), event="step")
        case domain.NodeRun() as run:
            return ServerSentEvent(data=NodeModel.of(run), event="node")
        case domain.Scene() as scene:
            return ServerSentEvent(data=SceneModel.of(scene), event="scene")
        case domain.JobState() as state:
            return ServerSentEvent(data=JobState.of(state), event="job")


def add_commands(router: APIRouter, service: JobService) -> None:
    @router.post(
        "/{job_id}/retry",
        status_code=HTTPStatus.ACCEPTED,
        responses=error_responses(JobNotFoundError, JobNotRetryableError),
    )
    def retry(job_id: str) -> JobModel:
        return JobModel.of_job(service.retry(job_id))

    @router.post(
        "/{job_id}/review",
        status_code=HTTPStatus.ACCEPTED,
        responses=error_responses(JobNotFoundError, JobNotAwaitingReviewError),
    )
    def approve_script(job_id: str) -> JobModel:
        return JobModel.of_job(service.approve(job_id))

    @router.post(
        "/{job_id}/scenes/{number}/regenerate",
        status_code=HTTPStatus.ACCEPTED,
        responses=error_responses(
            JobNotFoundError,
            JobStillRunningError,
            JobHasNoScriptError,
            SceneNotFoundError,
            JobScriptUnavailableError,
        ),
    )
    def regenerate(job_id: str, number: int, request: RegenerateRequest | None = None) -> JobModel:
        prompt = request.image_prompt if request else None
        return JobModel.of_job(service.regenerate_scene(job_id, number, prompt))

    @router.post(
        "/{job_id}/steps/{name}/rerun",
        status_code=HTTPStatus.ACCEPTED,
        responses=error_responses(
            JobNotFoundError,
            StepNotFoundError,
            JobStillRunningError,
            JobMetricsUnavailableError,
        ),
    )
    def rerun(job_id: str, name: str) -> JobModel:
        return JobModel.of_job(service.rerun_step(job_id, name))


def job_routes(service: JobService) -> APIRouter:
    router = APIRouter(prefix="/api/jobs", tags=["jobs"])

    def existing_job(job_id: str) -> str:
        service.require(job_id)
        return job_id

    @router.post(
        "",
        status_code=HTTPStatus.CREATED,
        responses=error_responses(ElevenLabsKeyMissingError, JobWorkflowNotValidError),
    )
    def create_job(request: JobRequest) -> JobModel:
        return JobModel.of_job(service.create(request.topic, request.providers, request.workflow))

    @router.post(
        "/batch",
        status_code=HTTPStatus.CREATED,
        responses=error_responses(ElevenLabsKeyMissingError, JobWorkflowNotValidError),
    )
    def create_batch(request: BatchRequest) -> list[JobSummary]:
        listings = service.create_batch(request.topics, request.providers, request.workflow)
        return [JobSummary.of_listing(listing) for listing in listings]

    @router.get("")
    def list_jobs(
        limit: Annotated[int, Query(ge=1, le=MAX_LIST)] = DEFAULT_LIST,
    ) -> list[JobSummary]:
        return [JobSummary.of_listing(listing) for listing in service.list_recent(limit)]

    @router.get("/{job_id}", responses=error_responses(JobNotFoundError))
    def get_job(job_id: str) -> JobModel:
        return JobModel.of_job(service.get(job_id))

    @router.get(
        "/{job_id}/workflow",
        responses=error_responses(JobNotFoundError, JobWorkflowUnavailableError),
    )
    def get_job_workflow(job_id: str) -> Workflow:
        return service.workflow_of(job_id)

    add_commands(router, service)

    @router.get(
        "/{job_id}/files/{path:path}",
        responses=error_responses(JobNotFoundError, JobFileNotFoundError),
    )
    def get_file(job_id: str, path: str) -> FileResponse:
        return FileResponse(service.job_file(job_id, path), headers=NO_CACHE)

    @router.get("/{job_id}/events", response_class=EventSourceResponse)
    async def events(
        job_id: Annotated[str, Depends(existing_job)],
    ) -> AsyncIterator[ServerSentEvent]:
        async for event in service.events(job_id):
            yield server_sent(event)

    return router
