"""The HTTP and SSE API: create a job, follow its progress, retry it, fetch its files.

The contract is docs/architecture/overview.md › HTTP and SSE API. The API only reads and writes the
SQLite queue (`reelforge.queue.store`); the worker process runs the pipeline. Scene events and
scene regeneration arrive with the keyframe previews (#13).
"""

import asyncio
import os
import sqlite3
from collections.abc import AsyncIterator
from contextlib import closing
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.sse import EventSourceResponse, ServerSentEvent
from pydantic import BaseModel, field_validator

from reelforge.cli import JobProviders
from reelforge.providers.cloud.elevenlabs import KEY_VARIABLE
from reelforge.queue import store

POLL_SECONDS = 0.5
MAX_TOPIC = 200
VIDEO = "assemble/final.mp4"

JobStatus = Literal["queued", "running", "done", "failed"]
StepStatus = Literal["pending", "running", "done", "failed", "skipped"]


class StepModel(BaseModel):
    name: str
    status: StepStatus
    scenes_done: int
    scenes_total: int | None
    seconds: float | None
    peak_memory_mb: int | None
    error: str | None


class JobState(BaseModel):
    """The `job` event: the job's status and, once it is done, its video."""

    status: JobStatus
    video: str | None


class JobModel(JobState):
    id: str
    topic: str
    steps: list[StepModel]


class JobRequest(BaseModel):
    topic: str
    providers: JobProviders = JobProviders()

    @field_validator("topic")
    @classmethod
    def trimmed(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("The topic is empty. Enter a topic and try again.")
        if len(value) > MAX_TOPIC:
            raise ValueError(
                f"The topic is longer than {MAX_TOPIC} characters. Shorten it and try again."
            )
        return value


def state(job: sqlite3.Row) -> JobState:
    done = job["status"] == "done"
    return JobState(status=job["status"], video=VIDEO if done else None)


def read_job(db: sqlite3.Connection, job_id: str) -> JobModel | None:
    job = store.get_job(db, job_id)
    if job is None:
        return None
    steps = [StepModel(**dict(row)) for row in store.get_steps(db, job_id)]
    return JobModel(id=job["id"], topic=job["topic"], steps=steps, **state(job).model_dump())


def create_app(jobs: Path) -> FastAPI:
    """The API for the queue and job folders in `jobs`; the worker must use the same folder."""
    app = FastAPI(title="Reelforge")

    def connect() -> sqlite3.Connection:
        # A connection belongs to the thread that opened it, so every request opens its own.
        return store.connect(jobs / "reelforge.db")

    def existing_job(job_id: str) -> str:
        with closing(connect()) as db:
            if store.get_job(db, job_id) is None:
                raise HTTPException(
                    404, "This job does not exist. Check the link or start a new video."
                )
        return job_id

    Existing = Annotated[str, Depends(existing_job)]

    @app.exception_handler(RequestValidationError)
    def invalid_request(request: Request, error: RequestValidationError) -> JSONResponse:
        first = error.errors()[0]
        if first["type"] == "value_error":
            detail = str(first["ctx"]["error"])
        else:
            where = ".".join(str(part) for part in first["loc"][1:]) or "body"
            detail = f"The request is not valid ({where}: {first['msg']}). Check it and try again."
        return JSONResponse({"detail": detail}, status_code=422)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/jobs", status_code=201)
    def create_job(request: JobRequest) -> JobModel:
        if request.providers.voice == "elevenlabs" and not os.environ.get(KEY_VARIABLE):
            raise HTTPException(
                422,
                f"{KEY_VARIABLE} is not set, so the ElevenLabs voice is unavailable. "
                "Set the key or choose the kokoro voice.",
            )
        with closing(connect()) as db:
            job_id = store.create_job(db, request.topic, request.providers.model_dump_json())
            job = read_job(db, job_id)
        assert job is not None
        return job

    @app.get("/api/jobs/{job_id}")
    def get_job(job_id: Existing) -> JobModel:
        with closing(connect()) as db:
            job = read_job(db, job_id)
        assert job is not None
        return job

    @app.post("/api/jobs/{job_id}/retry", status_code=202)
    def retry(job_id: Existing) -> JobModel:
        with closing(connect()) as db:
            if not store.retry_job(db, job_id):
                raise HTTPException(409, "Only a failed job can be retried.")
            job = read_job(db, job_id)
        assert job is not None
        return job

    @app.get("/api/jobs/{job_id}/files/{path:path}")
    def get_file(job_id: Existing, path: str) -> FileResponse:
        root = (jobs / job_id).resolve()
        try:
            file = (root / path).resolve()
        except (OSError, ValueError):
            file = root
        if not file.is_relative_to(root) or not file.is_file():
            raise HTTPException(404, "This file does not exist.")
        return FileResponse(file)

    @app.get("/api/jobs/{job_id}/events", response_class=EventSourceResponse)
    async def events(job_id: Existing) -> AsyncIterator[ServerSentEvent]:
        """Every step and the job's state, then each change until the job is done or failed.

        The worker is another process, so the stream polls the database. A client that goes away
        cancels the generator, which ends the polling.
        """
        sent: dict[str, StepModel] = {}
        last: JobState | None = None
        with closing(connect()) as db:
            while True:
                job = read_job(db, job_id)
                if job is None:  # the database was replaced under the stream
                    return
                for step in job.steps:
                    if sent.get(step.name) != step:
                        sent[step.name] = step
                        yield ServerSentEvent(data=step, event="step")
                current = JobState(status=job.status, video=job.video)
                if current != last:
                    last = current
                    yield ServerSentEvent(data=current, event="job")
                    if current.status in ("done", "failed"):
                        return
                await asyncio.sleep(POLL_SECONDS)

    return app


app = create_app(Path("jobs"))
