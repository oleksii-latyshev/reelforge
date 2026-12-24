import asyncio
from collections.abc import AsyncIterator, Sequence
from pathlib import Path

from reelforge.core import ELEVENLABS_KEY
from reelforge.modules.jobs.domain import (
    Job,
    JobListing,
    JobProviders,
    JobState,
    NodeRun,
    Scene,
    StoredJob,
    StreamEvent,
    StreamEventName,
    can_approve,
    can_redo,
    is_settled,
    job_workflow_for,
    nodes_after_script,
    state_of,
    steps_of,
)
from reelforge.modules.jobs.errors import (
    ElevenLabsKeyMissingError,
    JobFileNotFoundError,
    JobHasNoScriptError,
    JobNotAwaitingReviewError,
    JobNotFoundError,
    JobNotRetryableError,
    JobStillRunningError,
    JobWorkflowNotValidError,
    JobWorkflowUnavailableError,
    SceneNotFoundError,
    StepNotFoundError,
)
from reelforge.modules.jobs.ports import JobFolders, JobStore, SceneReader
from reelforge.modules.workflows import (
    Workflow,
    WorkflowError,
    has_key,
    parse,
    redone_from,
    template,
)

POLL_SECONDS = 0.5
STILL_RUNNING_AFTER_RACE = "The video is still being made. Wait until it finishes."


def graph_of(stored: StoredJob) -> Workflow:
    return parse(stored.definition) if stored.definition else template()


class JobService:
    def __init__(
        self, store: JobStore, folders: JobFolders, poll_seconds: float = POLL_SECONDS
    ) -> None:
        self._store = store
        self._folders = folders
        self._poll_seconds = poll_seconds

    def create(self, topic: str, providers: JobProviders, workflow: Workflow | None) -> Job:
        [job_id] = self._queue([topic], providers, workflow)
        return self.get(job_id)

    def create_batch(
        self, topics: Sequence[str], providers: JobProviders, workflow: Workflow | None
    ) -> list[JobListing]:
        job_ids = self._queue(topics, providers, workflow)
        return [self._listing(self.require(job_id)) for job_id in job_ids]

    def _queue(
        self, topics: Sequence[str], providers: JobProviders, workflow: Workflow | None
    ) -> list[str]:
        if providers.voice == "elevenlabs" and not has_key(ELEVENLABS_KEY):
            raise ElevenLabsKeyMissingError(ELEVENLABS_KEY)
        try:
            for topic in topics:
                job_workflow_for(topic, workflow, providers)
        except WorkflowError as error:
            raise JobWorkflowNotValidError(str(error)) from error
        chosen = providers.model_dump_json(exclude_unset=True)
        return self._store.create_batch(topics, chosen, workflow)

    def require(self, job_id: str) -> StoredJob:
        stored = self._store.find(job_id)
        if stored is None:
            raise JobNotFoundError(job_id)
        return stored

    def get(self, job_id: str) -> Job:
        stored = self.require(job_id)
        return self._read(stored, self._folders.open(job_id, graph_of(stored)))

    def list_recent(self, limit: int) -> list[JobListing]:
        return [self._listing(stored) for stored in self._store.list_recent(limit)]

    def workflow_of(self, job_id: str) -> Workflow:
        stored = self.require(job_id)
        try:
            return job_workflow_for(
                stored.record.topic,
                parse(stored.definition) if stored.definition else None,
                JobProviders.model_validate_json(stored.record.providers),
            )
        except WorkflowError as error:
            raise JobWorkflowUnavailableError(str(error)) from error

    def retry(self, job_id: str) -> Job:
        self.require(job_id)
        if not self._store.retry(job_id):
            raise JobNotRetryableError
        return self.get(job_id)

    def approve(self, job_id: str) -> Job:
        if not can_approve(self.require(job_id).record.status):
            raise JobNotAwaitingReviewError
        self._folders.approve(job_id)
        self._store.approve_review(job_id)
        return self.get(job_id)

    def regenerate_scene(self, job_id: str, number: int, image_prompt: str | None) -> Job:
        stored = self.require(job_id)
        if not can_redo(stored.record.status):
            raise JobStillRunningError
        workflow = graph_of(stored)
        scenes = self._folders.open(job_id, workflow).read()
        if not scenes:
            raise JobHasNoScriptError
        if not 1 <= number <= len(scenes):
            raise SceneNotFoundError(len(scenes))
        self._folders.regenerate_scene(job_id, number, image_prompt)
        if not self._store.requeue(job_id, nodes_after_script(workflow)):
            raise JobStillRunningError(STILL_RUNNING_AFTER_RACE)
        return self.get(job_id)

    def rerun_step(self, job_id: str, name: str) -> Job:
        stored = self.require(job_id)
        if name not in [step.id for step in steps_of(stored.nodes)]:
            raise StepNotFoundError(name)
        if not can_redo(stored.record.status):
            raise JobStillRunningError
        redone = redone_from(graph_of(stored), name)
        self._folders.start_over(job_id, redone)
        if not self._store.requeue(job_id, redone):
            raise JobStillRunningError(STILL_RUNNING_AFTER_RACE)
        return self.get(job_id)

    def job_file(self, job_id: str, path: str) -> Path:
        self.require(job_id)
        file = self._folders.resolve_file(job_id, path)
        if file is None:
            raise JobFileNotFoundError
        return file

    async def events(self, job_id: str) -> AsyncIterator[StreamEvent]:
        sent: dict[tuple[StreamEventName, str | int], NodeRun | Scene] = {}
        last: JobState | None = None
        scenes: SceneReader | None = None
        while True:
            stored = self._store.find(job_id)
            if stored is None:
                return
            scenes = scenes or self._folders.open(job_id, graph_of(stored))
            job = self._read(stored, scenes)
            for name, key, data in _changes(job, stored.nodes):
                if sent.get((name, key)) != data:
                    sent[name, key] = data
                    yield StreamEvent(name, data)
            if job.state != last:
                last = job.state
                yield StreamEvent("job", job.state)
                if is_settled(job.state.status):
                    return
            await asyncio.sleep(self._poll_seconds)

    def _listing(self, stored: StoredJob) -> JobListing:
        scenes = self._folders.open(stored.record.id, graph_of(stored))
        return JobListing(stored.record, state_of(stored.record.status, scenes.video))

    def _read(self, stored: StoredJob, scenes: SceneReader) -> Job:
        read = scenes.read()
        return Job(
            record=stored.record,
            steps=steps_of(stored.nodes),
            scenes=read,
            state=state_of(stored.record.status, scenes.video),
        )


def _changes(
    job: Job, nodes: list[NodeRun]
) -> list[tuple[StreamEventName, str | int, NodeRun | Scene]]:
    return [
        *[("step", step.id, step) for step in job.steps],
        *[("node", node.id, node) for node in nodes],
        *[("scene", scene.number, scene) for scene in job.scenes],
    ]
