"""The HTTP and SSE API: create a job, follow its progress, retry it, fetch its files.

The contract is docs/architecture/overview.md › HTTP and SSE API. The API reads and writes the
SQLite queue (`reelforge.queue.store`) and reads the job folder for scenes; the worker process runs
the pipeline.
"""

import asyncio
import os
import sqlite3
from collections.abc import AsyncIterator
from contextlib import closing
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.sse import EventSourceResponse, ServerSentEvent
from pydantic import BaseModel, ValidationError, field_validator

from reelforge.cli import JobProviders, job_workflow_for
from reelforge.core import register_api_errors
from reelforge.modules.saved_workflows import (
    SavedWorkflowService,
    SqliteSavedWorkflowStore,
    saved_workflow_routes,
)
from reelforge.pipeline.job import JobError, approve, regenerate_scene
from reelforge.pipeline.keyframes import keyframe_path
from reelforge.pipeline.script import Script, read_script, script_path
from reelforge.providers.cloud.elevenlabs import KEY_VARIABLE
from reelforge.queue import store
from reelforge.workflow.check import WorkflowCheck, check_workflow
from reelforge.workflow.engine import first_folder, video_file
from reelforge.workflow.model import (
    TEMPLATES,
    Draft,
    Workflow,
    WorkflowError,
    loops,
    parse,
    reaches,
    template,
)
from reelforge.workflow.nodes import NODE_TYPES, PROVIDERS, PortType, provider_choices
from reelforge.workflow_routes import workflow_routes

POLL_SECONDS = 0.5
MAX_TOPIC = 200
MAX_IMAGE_PROMPT = 1000
MAX_LIST = 100

JobStatus = Literal["queued", "running", "waiting", "done", "failed"]
StepStatus = Literal["pending", "running", "waiting", "done", "failed", "skipped"]


class StepModel(BaseModel):
    name: str
    status: StepStatus
    scenes_done: int
    scenes_total: int | None
    seconds: float | None
    peak_memory_mb: int | None
    error: str | None
    # In a critic loop: the round running, or the number of rounds once it ended.
    round: int | None = None


class JobState(BaseModel):
    """The `job` event: the job's status and, once it is done, its video."""

    status: JobStatus
    video: str | None


class SceneModel(BaseModel):
    """A scene and its keyframe; `keyframe_version` changes whenever the keyframe is rewritten."""

    number: int
    narration: str
    image_prompt: str
    keyframe: str | None
    keyframe_version: int | None


class JobModel(JobState):
    id: str
    topic: str
    steps: list[StepModel]
    scenes: list[SceneModel]


class JobSummary(JobState):
    """A job in `GET /api/jobs`: no steps or scenes, which take a read of the job folder each."""

    id: str
    topic: str
    created_at: str


class NodeModel(BaseModel):
    """The `node` event: one node run of the job's workflow, the topic input included."""

    id: str
    type: str
    status: StepStatus
    scenes_done: int
    scenes_total: int | None
    seconds: float | None
    peak_memory_mb: int | None
    error: str | None
    round: int | None = None


class ProviderModel(BaseModel):
    id: str
    title: str
    local: bool
    key: str | None
    # Local, or a cloud provider whose key is set in the API's environment.
    available: bool
    # Called for real; a cloud provider that is not was only tested on recorded responses.
    live: bool


class NodeTypeModel(BaseModel):
    type: str
    title: str
    description: str
    inputs: dict[str, PortType]
    outputs: dict[str, PortType]
    # Inputs only a loop's edge with max_rounds may feed; they may stay unconnected.
    loop_inputs: dict[str, PortType] = {}
    params: dict[str, Any]
    providers: list[ProviderModel]
    # JSON Schema of an agent's answer; None for a step that is not an agent.
    answer: dict[str, Any] | None = None


class TemplateModel(BaseModel):
    id: str
    workflow: Workflow


class JobRequest(BaseModel):
    topic: str
    providers: JobProviders = JobProviders()
    # Default: the `explainer-reel` template.
    workflow: Workflow | None = None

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


class RegenerateRequest(BaseModel):
    image_prompt: str | None = None

    @field_validator("image_prompt")
    @classmethod
    def trimmed(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError(
                "The image prompt is empty. Enter a prompt, or leave it out to draw a new variant."
            )
        if len(value) > MAX_IMAGE_PROMPT:
            raise ValueError(
                f"The image prompt is longer than {MAX_IMAGE_PROMPT} characters. "
                "Shorten it and try again."
            )
        return value


class SceneReader:
    """The scenes of one job folder: the script.json of its first script node plus which keyframes
    of its first keyframes node exist.

    script.json is parsed again only when its modification time changes, so a stream that reads
    every half second costs one `stat` per file.
    """

    def __init__(self, job_dir: Path, workflow: Workflow) -> None:
        self.job_dir = job_dir
        self.script_dir = first_folder(workflow, "script", job_dir)
        self.keyframes_dir = first_folder(workflow, "keyframes", job_dir)
        final = video_file(workflow, job_dir)
        self.video = final.relative_to(job_dir).as_posix() if final else None
        self.stamp: int | None = None
        self.script: Script | None = None

    def read(self) -> list[SceneModel]:
        try:
            if self.script_dir is None:
                raise OSError("The workflow has no script node.")
            stamp = script_path(self.script_dir).stat().st_mtime_ns
            if stamp != self.stamp:
                self.script, self.stamp = read_script(self.script_dir), stamp
        except (OSError, ValidationError):  # not written yet, or hand-edited into an invalid file
            self.script, self.stamp = None, None
        if self.script is None:
            return []
        return [
            self.scene(number, scene.narration, scene.image_prompt)
            for number, scene in enumerate(self.script.scenes, start=1)
        ]

    def scene(self, number: int, narration: str, image_prompt: str) -> SceneModel:
        try:
            if self.keyframes_dir is None:
                raise OSError("The workflow has no keyframes node.")
            path = keyframe_path(self.keyframes_dir, number)
            version: int | None = path.stat().st_mtime_ns // 1_000_000
        except OSError:
            version = None
        keyframe = path.relative_to(self.job_dir).as_posix() if version is not None else None
        return SceneModel(
            number=number,
            narration=narration,
            image_prompt=image_prompt,
            keyframe=keyframe,
            keyframe_version=version,
        )


def state(job: sqlite3.Row, scenes: SceneReader) -> JobState:
    done = job["status"] == "done"
    return JobState(status=job["status"], video=scenes.video if done else None)


def job_graph(db: sqlite3.Connection, job_id: str) -> Workflow:
    """The workflow a job runs, as stored; a job from before workflows runs the template."""
    definition = store.get_workflow(db, job_id)
    return parse(definition) if definition else template()


def reader(db: sqlite3.Connection, jobs: Path, job_id: str) -> SceneReader:
    return SceneReader(jobs / job_id, job_graph(db, job_id))


def read_nodes(db: sqlite3.Connection, job_id: str) -> list[NodeModel]:
    rows = [dict(row) for row in store.get_nodes(db, job_id)]
    return [NodeModel(id=row.pop("node_id"), **row) for row in rows]


def node_types() -> list[NodeTypeModel]:
    return [
        NodeTypeModel(
            type=name,
            title=kind.title,
            description=kind.description,
            inputs=kind.inputs,
            outputs=kind.outputs,
            loop_inputs=kind.loop_inputs,
            params=kind.params.model_json_schema(),
            answer=kind.answer.model_json_schema() if kind.answer else None,
            providers=[
                ProviderModel(
                    id=provider,
                    title=PROVIDERS[provider].title,
                    local=PROVIDERS[provider].local,
                    key=PROVIDERS[provider].key,
                    available=PROVIDERS[provider].local
                    or bool(os.environ.get(PROVIDERS[provider].key or "")),
                    live=PROVIDERS[provider].live,
                )
                for provider in provider_choices(kind.params)
            ],
        )
        for name, kind in NODE_TYPES.items()
    ]


def read_job(db: sqlite3.Connection, job_id: str, scenes: SceneReader) -> JobModel | None:
    """The job as stored. The scenes are read last: a job seen `done` has all its keyframes."""
    job = store.get_job(db, job_id)
    if job is None:
        return None
    steps = [StepModel(**dict(row)) for row in store.get_steps(db, job_id)]
    return JobModel(
        id=job["id"],
        topic=job["topic"],
        steps=steps,
        scenes=scenes.read(),
        **state(job, scenes).model_dump(),
    )


def create_app(jobs: Path) -> FastAPI:
    """The API for the queue and job folders in `jobs`; the worker must use the same folder."""
    app = FastAPI(title="Reelforge")
    register_api_errors(app)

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

    @app.get("/api/nodes")
    def nodes() -> list[NodeTypeModel]:
        """The node registry: ports, params as JSON Schema and providers of every node type."""
        return node_types()

    @app.get("/api/workflows/templates")
    def templates() -> list[TemplateModel]:
        return [TemplateModel(id=name, workflow=template(name)) for name in TEMPLATES]

    @app.post("/api/workflows/check")
    def check(workflow: Draft) -> WorkflowCheck:
        """What a run would meet, without running anything or creating a job."""
        return check_workflow(workflow)

    saved_workflows = SavedWorkflowService(
        SqliteSavedWorkflowStore(connect), built_in_name=template().name
    )
    app.include_router(workflow_routes())
    app.include_router(saved_workflow_routes(saved_workflows))

    @app.post("/api/jobs", status_code=201)
    def create_job(request: JobRequest) -> JobModel:
        if request.providers.voice == "elevenlabs" and not os.environ.get(KEY_VARIABLE):
            raise HTTPException(
                422,
                f"{KEY_VARIABLE} is not set, so the ElevenLabs voice is unavailable. "
                "Set the key or choose the kokoro voice.",
            )
        try:
            # Validates the voice choice against the workflow, as the worker will apply it.
            job_workflow_for(request.topic, request.workflow, request.providers)
        except WorkflowError as error:
            raise HTTPException(422, str(error)) from error
        with closing(connect()) as db:
            job_id = store.create_job(
                # Only what the request chose: `{}` keeps the workflow's own voice.
                db,
                request.topic,
                request.providers.model_dump_json(exclude_unset=True),
                request.workflow,
            )
            job = read_job(db, job_id, reader(db, jobs, job_id))
        assert job is not None
        return job

    @app.get("/api/jobs")
    def list_jobs(limit: Annotated[int, Query(ge=1, le=MAX_LIST)] = 20) -> list[JobSummary]:
        """The newest jobs first."""
        with closing(connect()) as db:
            return [
                JobSummary(
                    id=row["id"],
                    topic=row["topic"],
                    created_at=row["created_at"],
                    **state(row, reader(db, jobs, row["id"])).model_dump(),
                )
                for row in store.list_jobs(db, limit)
            ]

    @app.get("/api/jobs/{job_id}")
    def get_job(job_id: Existing) -> JobModel:
        with closing(connect()) as db:
            job = read_job(db, job_id, reader(db, jobs, job_id))
        assert job is not None
        return job

    @app.get("/api/jobs/{job_id}/workflow")
    def get_job_workflow(job_id: Existing) -> Workflow:
        """The workflow the job runs, with its topic and voice applied, as the worker builds it."""
        with closing(connect()) as db:
            job = store.get_job(db, job_id)
            assert job is not None
            definition = store.get_workflow(db, job_id)
        try:
            return job_workflow_for(
                job["topic"],
                parse(definition) if definition else None,
                JobProviders.model_validate_json(job["providers"]),
            )
        except WorkflowError as error:  # a cloud key was removed since the job was created
            raise HTTPException(409, str(error)) from error

    @app.post("/api/jobs/{job_id}/retry", status_code=202)
    def retry(job_id: Existing) -> JobModel:
        with closing(connect()) as db:
            if not store.retry_job(db, job_id):
                raise HTTPException(409, "Only a failed job can be retried.")
            job = read_job(db, job_id, reader(db, jobs, job_id))
        assert job is not None
        return job

    @app.post("/api/jobs/{job_id}/review", status_code=202)
    def approve_script(job_id: Existing) -> JobModel:
        """Approve the script a waiting job's review holds, and queue the job to go on."""
        with closing(connect()) as db:
            job = store.get_job(db, job_id)
            assert job is not None
            if job["status"] != "waiting":
                raise HTTPException(409, "Only a job that waits for a review can be approved.")
            approve(jobs / job_id)
            store.approve_review(db, job_id)
            answer = read_job(db, job_id, reader(db, jobs, job_id))
        assert answer is not None
        return answer

    @app.post("/api/jobs/{job_id}/scenes/{number}/regenerate", status_code=202)
    def regenerate(
        job_id: Existing, number: int, request: RegenerateRequest | None = None
    ) -> JobModel:
        """Redraw one scene, with an edited image prompt or, without one, a new variant."""
        with closing(connect()) as db:
            job = store.get_job(db, job_id)
            assert job is not None
            if job["status"] not in ("done", "failed"):
                raise HTTPException(
                    409, "The video is still being made. Wait until it finishes, then try again."
                )
            workflow = job_graph(db, job_id)
            scenes = SceneReader(jobs / job_id, workflow).read()
            if not scenes:
                raise HTTPException(
                    409,
                    "This job has no script yet, so there is no scene to regenerate. Press Retry.",
                )
            if not 1 <= number <= len(scenes):
                raise HTTPException(
                    404, f"This scene does not exist; the job has scenes 1 to {len(scenes)}."
                )
            prompt = request.image_prompt if request else None
            try:
                regenerate_scene(jobs / job_id, number, prompt)
            except JobError as error:  # the script went away since it was read
                raise HTTPException(409, str(error)) from error
            script = workflow.of_type("script")[0].id
            critics = {loop.critic for loop in loops(workflow)}
            after = [
                node.id
                for node in workflow.nodes
                if node.id != script
                and node.id not in critics
                and reaches(workflow, script, node.id)
            ]
            if not store.regenerate_job(db, job_id, after):
                raise HTTPException(409, "The video is still being made. Wait until it finishes.")
            result = read_job(db, job_id, reader(db, jobs, job_id))
        assert result is not None
        return result

    @app.get("/api/jobs/{job_id}/files/{path:path}")
    def get_file(job_id: Existing, path: str) -> FileResponse:
        root = (jobs / job_id).resolve()
        try:
            file = (root / path).resolve()
        except (OSError, ValueError):
            file = root
        if not file.is_relative_to(root) or not file.is_file():
            raise HTTPException(404, "This file does not exist.")
        # A regenerated scene rewrites files under the same name, such as `assemble/final.mp4`, so
        # the browser must check for a newer copy instead of reusing the cached one.
        return FileResponse(file, headers={"Cache-Control": "no-cache"})

    @app.get("/api/jobs/{job_id}/events", response_class=EventSourceResponse)
    async def events(job_id: Existing) -> AsyncIterator[ServerSentEvent]:
        """Every step, scene and the job's state, then each change until the job is done or failed.

        The worker is another process, so the stream polls the database. A client that goes away
        cancels the generator, which ends the polling.
        """
        sent: dict[str, StepModel] = {}
        sent_nodes: dict[str, NodeModel] = {}
        sent_scenes: dict[int, SceneModel] = {}
        last: JobState | None = None
        with closing(connect()) as db:
            scenes = reader(db, jobs, job_id)
            while True:
                job = read_job(db, job_id, scenes)
                if job is None:  # the database was replaced under the stream
                    return
                for step in job.steps:
                    if sent.get(step.name) != step:
                        sent[step.name] = step
                        yield ServerSentEvent(data=step, event="step")
                for node in read_nodes(db, job_id):
                    if sent_nodes.get(node.id) != node:
                        sent_nodes[node.id] = node
                        yield ServerSentEvent(data=node, event="node")
                for scene in job.scenes:
                    if sent_scenes.get(scene.number) != scene:
                        sent_scenes[scene.number] = scene
                        yield ServerSentEvent(data=scene, event="scene")
                current = JobState(status=job.status, video=job.video)
                if current != last:
                    last = current
                    yield ServerSentEvent(data=current, event="job")
                    if current.status in ("done", "failed", "waiting"):
                        return
                await asyncio.sleep(POLL_SECONDS)

    return app


app = create_app(Path("jobs"))
