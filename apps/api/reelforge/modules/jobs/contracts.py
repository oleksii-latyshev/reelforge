from typing import Annotated, Self

from pydantic import AfterValidator, BaseModel, field_validator

from reelforge.modules.jobs import domain
from reelforge.modules.jobs.domain import JobProviders, JobStatus, StepStatus
from reelforge.modules.workflows import Workflow

MAX_TOPIC = 200
MAX_TOPICS = 20
MAX_IMAGE_PROMPT = 1000
TOPIC_EMPTY = "The topic is empty. Enter a topic and try again."
TOPIC_TOO_LONG = f"The topic is longer than {MAX_TOPIC} characters. Shorten it and try again."
TOPICS_EMPTY = "There are no topics. Enter at least one and try again."
TOO_MANY_TOPICS = f"A batch takes up to {MAX_TOPICS} topics. Remove some and try again."
PROMPT_EMPTY = "The image prompt is empty. Enter a prompt, or leave it out to draw a new variant."
PROMPT_TOO_LONG = (
    f"The image prompt is longer than {MAX_IMAGE_PROMPT} characters. Shorten it and try again."
)


class StepModel(BaseModel):
    name: str
    status: StepStatus
    scenes_done: int
    scenes_total: int | None
    seconds: float | None
    peak_memory_mb: int | None
    error: str | None
    round: int | None = None

    @classmethod
    def of(cls, node: domain.NodeRun) -> Self:
        return cls(
            name=node.id,
            status=node.status,
            scenes_done=node.scenes_done,
            scenes_total=node.scenes_total,
            seconds=node.seconds,
            peak_memory_mb=node.peak_memory_mb,
            error=node.error,
            round=node.round,
        )


class NodeModel(BaseModel):
    id: str
    type: str
    status: StepStatus
    scenes_done: int
    scenes_total: int | None
    seconds: float | None
    peak_memory_mb: int | None
    error: str | None
    round: int | None = None

    @classmethod
    def of(cls, node: domain.NodeRun) -> Self:
        return cls(
            id=node.id,
            type=node.type,
            status=node.status,
            scenes_done=node.scenes_done,
            scenes_total=node.scenes_total,
            seconds=node.seconds,
            peak_memory_mb=node.peak_memory_mb,
            error=node.error,
            round=node.round,
        )


class JobState(BaseModel):
    status: JobStatus
    video: str | None

    @classmethod
    def of(cls, state: domain.JobState) -> Self:
        return cls(status=state.status, video=state.video)


class SceneModel(BaseModel):
    number: int
    narration: str
    image_prompt: str
    keyframe: str | None
    keyframe_version: int | None

    @classmethod
    def of(cls, scene: domain.Scene) -> Self:
        return cls(
            number=scene.number,
            narration=scene.narration,
            image_prompt=scene.image_prompt,
            keyframe=scene.keyframe,
            keyframe_version=scene.keyframe_version,
        )


class JobModel(JobState):
    id: str
    topic: str
    steps: list[StepModel]
    scenes: list[SceneModel]

    @classmethod
    def of_job(cls, job: domain.Job) -> Self:
        return cls(
            id=job.record.id,
            topic=job.record.topic,
            steps=[StepModel.of(step) for step in job.steps],
            scenes=[SceneModel.of(scene) for scene in job.scenes],
            status=job.state.status,
            video=job.state.video,
        )


class JobSummary(JobState):
    id: str
    topic: str
    created_at: str

    @classmethod
    def of_listing(cls, listing: domain.JobListing) -> Self:
        return cls(
            id=listing.record.id,
            topic=listing.record.topic,
            created_at=listing.record.created_at,
            status=listing.state.status,
            video=listing.state.video,
        )


def trimmed_topic(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError(TOPIC_EMPTY)
    if len(value) > MAX_TOPIC:
        raise ValueError(TOPIC_TOO_LONG)
    return value


Topic = Annotated[str, AfterValidator(trimmed_topic)]


class JobRequest(BaseModel):
    topic: Topic
    providers: JobProviders = JobProviders()
    workflow: Workflow | None = None


class BatchRequest(BaseModel):
    topics: list[Topic]
    providers: JobProviders = JobProviders()
    workflow: Workflow | None = None

    @field_validator("topics")
    @classmethod
    def countable(cls, value: list[str]) -> list[str]:
        if not value:
            raise ValueError(TOPICS_EMPTY)
        if len(value) > MAX_TOPICS:
            raise ValueError(TOO_MANY_TOPICS)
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
            raise ValueError(PROMPT_EMPTY)
        if len(value) > MAX_IMAGE_PROMPT:
            raise ValueError(PROMPT_TOO_LONG)
        return value
