import asyncio
from collections.abc import Callable
from pathlib import Path

import pytest

from reelforge.core import ELEVENLABS_KEY
from reelforge.modules.jobs import JobProviders
from reelforge.modules.jobs.domain import JobState, StreamEvent
from reelforge.modules.jobs.errors import (
    ElevenLabsKeyMissingError,
    JobFileNotFoundError,
    JobHasNoScriptError,
    JobNotAwaitingReviewError,
    JobNotFoundError,
    JobNotRetryableError,
    JobStillRunningError,
    JobWorkflowNotValidError,
    SceneNotFoundError,
    StepNotFoundError,
)
from reelforge.modules.jobs.service import JobService
from reelforge.modules.workflows import template
from tests.modules.jobs.builders import STEPS, TOPIC, a_scene
from tests.modules.jobs.fakes import FakeFolders, InMemoryJobStore


@pytest.fixture
def store() -> InMemoryJobStore:
    return InMemoryJobStore()


@pytest.fixture
def folders() -> FakeFolders:
    return FakeFolders()


@pytest.fixture
def service(store: InMemoryJobStore, folders: FakeFolders) -> JobService:
    return JobService(store, folders, poll_seconds=0)


def a_job(service: JobService, store: InMemoryJobStore, *, finished: bool = True) -> str:
    job_id = service.create(TOPIC, JobProviders(), None).record.id
    if finished:
        store.finish(job_id, "done")
    return job_id


def test_a_created_job_is_queued_with_every_step_pending(service: JobService) -> None:
    job = service.create(TOPIC, JobProviders(), None)

    assert (job.record.status, job.state.video) == ("queued", None)
    assert [step.id for step in job.steps] == list(STEPS)
    assert {step.status for step in job.steps} == {"pending"}


def test_only_the_voice_the_request_chose_is_stored(
    service: JobService, store: InMemoryJobStore
) -> None:
    default = service.create(TOPIC, JobProviders(), None)
    kokoro = service.create(TOPIC, JobProviders(voice="kokoro"), None)

    assert store.records[default.record.id].providers == "{}"
    assert store.records[kokoro.record.id].providers == '{"voice":"kokoro"}'


def test_elevenlabs_needs_its_key(service: JobService, provider_keys: Callable[..., None]) -> None:
    with pytest.raises(ElevenLabsKeyMissingError):
        service.create(TOPIC, JobProviders(voice="elevenlabs"), None)

    provider_keys(ELEVENLABS_KEY)
    assert service.create(TOPIC, JobProviders(voice="elevenlabs"), None).record.status == "queued"


def test_a_workflow_that_cannot_run_is_refused_and_nothing_is_stored(
    service: JobService, store: InMemoryJobStore
) -> None:
    workflow = template().model_copy(deep=True)
    workflow.nodes[4].params["provider"] = "elevenlabs"

    with pytest.raises(JobWorkflowNotValidError):
        service.create(TOPIC, JobProviders(), workflow)

    assert not store.records


def test_an_unknown_job_is_not_found(service: JobService) -> None:
    for call in (service.get, service.retry, service.approve, service.workflow_of):
        with pytest.raises(JobNotFoundError):
            call("nope")


def test_the_newest_jobs_are_listed_first(service: JobService, store: InMemoryJobStore) -> None:
    first = a_job(service, store)
    second = a_job(service, store)

    assert [listing.record.id for listing in service.list_recent(1)] == [second]
    assert [listing.record.id for listing in service.list_recent(5)] == [second, first]


def test_only_a_failed_job_is_retried(service: JobService, store: InMemoryJobStore) -> None:
    job_id = a_job(service, store)
    with pytest.raises(JobNotRetryableError):
        service.retry(job_id)

    store.finish(job_id, "failed")
    store.update_node(job_id, "keyframes", status="failed", error="Broken.")

    job = service.retry(job_id)

    assert job.record.status == "queued"
    assert next(step for step in job.steps if step.id == "keyframes").status == "pending"


def test_a_review_is_approved_in_the_folder_then_the_job_is_queued(
    service: JobService, store: InMemoryJobStore, folders: FakeFolders
) -> None:
    job_id = a_job(service, store)
    with pytest.raises(JobNotAwaitingReviewError):
        service.approve(job_id)

    store.wait_for_review(job_id, "script")

    assert service.approve(job_id).record.status == "queued"
    assert folders.approved == [job_id]


def test_a_scene_is_regenerated_only_when_the_job_is_finished_and_has_it(
    service: JobService, store: InMemoryJobStore, folders: FakeFolders
) -> None:
    job_id = a_job(service, store, finished=False)
    with pytest.raises(JobStillRunningError):
        service.regenerate_scene(job_id, 1, None)

    store.finish(job_id, "failed")
    with pytest.raises(JobHasNoScriptError):
        service.regenerate_scene(job_id, 1, None)

    folders.scenes[job_id] = [a_scene(1), a_scene(2)]
    with pytest.raises(SceneNotFoundError):
        service.regenerate_scene(job_id, 3, None)

    job = service.regenerate_scene(job_id, 2, "a lit reef")

    assert folders.regenerated == [(job_id, 2, "a lit reef")]
    statuses = {step.id: step.status for step in job.steps}
    assert (job.record.status, statuses["script"], statuses["assemble"]) == (
        "queued",
        "pending",
        "pending",
    )
    assert all(statuses[name] == "pending" for name in STEPS[1:])


def test_a_file_is_resolved_by_the_folders(
    service: JobService, store: InMemoryJobStore, folders: FakeFolders, tmp_path: Path
) -> None:
    job_id = a_job(service, store)
    folders.files[job_id, "assemble/final.mp4"] = tmp_path / "final.mp4"

    assert service.job_file(job_id, "assemble/final.mp4") == tmp_path / "final.mp4"
    with pytest.raises(JobFileNotFoundError):
        service.job_file(job_id, "../secret")
    with pytest.raises(JobNotFoundError):
        service.job_file("nope", "assemble/final.mp4")


def collect(service: JobService, job_id: str) -> list[StreamEvent]:
    async def run() -> list[StreamEvent]:
        return [event async for event in service.events(job_id)]

    return asyncio.run(run())


def test_the_stream_of_a_settled_job_sends_steps_nodes_scenes_then_the_job(
    service: JobService, store: InMemoryJobStore, folders: FakeFolders
) -> None:
    job_id = a_job(service, store)
    folders.scenes[job_id] = [a_scene(1)]

    names = [event.name for event in collect(service, job_id)]

    assert names == ["step"] * 7 + ["node"] * 8 + ["scene", "job"]
    assert collect(service, job_id)[-1].data == JobState("done", "assemble/final.mp4")


def test_the_stream_of_a_missing_job_is_empty(service: JobService) -> None:
    assert collect(service, "nope") == []


def test_a_step_is_rerun_with_everything_after_it(
    service: JobService, store: InMemoryJobStore, folders: FakeFolders
) -> None:
    job_id = a_job(service, store, finished=False)
    with pytest.raises(JobStillRunningError):
        service.rerun_step(job_id, "voice")
    for name in STEPS:
        store.update_node(job_id, name, status="done")
    store.finish(job_id, "done")
    for name in ("nope", "topic"):
        with pytest.raises(StepNotFoundError):
            service.rerun_step(job_id, name)

    job = service.rerun_step(job_id, "voice")

    redone = ["voice", "subtitles", "motion", "assemble"]
    assert job.record.status == "queued"
    assert [step.id for step in job.steps if step.status == "pending"] == redone
    assert [step.id for step in job.steps if step.status == "done"] == [
        "script",
        "keyframes",
        "depth",
    ]
    assert folders.started_over == [(job_id, redone)]


def test_a_batch_is_queued_whole_or_not_at_all(
    service: JobService, store: InMemoryJobStore
) -> None:
    topics = ["Tides", "Volcanoes", "Bees"]
    workflow = template().model_copy(deep=True)
    workflow.nodes[4].params["provider"] = "elevenlabs"
    with pytest.raises(JobWorkflowNotValidError):
        service.create_batch(topics, JobProviders(), workflow)
    assert not store.records

    listings = service.create_batch(topics, JobProviders(), None)

    assert [listing.record.topic for listing in listings] == topics
    assert {listing.record.status for listing in listings} == {"queued"}
