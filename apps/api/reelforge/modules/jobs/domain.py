from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict

from reelforge.modules.workflows import Workflow, loops, reaches, template, with_params

JobStatus = Literal["queued", "running", "waiting", "done", "failed"]
StepStatus = Literal["pending", "running", "waiting", "done", "failed", "skipped"]
StreamEventName = Literal["step", "node", "scene", "job"]

TOPIC_NODE_TYPE = "topic"
SETTLED = frozenset[JobStatus](("done", "failed", "waiting"))
REGENERABLE = frozenset[JobStatus](("done", "failed"))


class JobProviders(BaseModel):
    model_config = ConfigDict(extra="forbid")

    voice: Literal["kokoro", "elevenlabs"] = "kokoro"


def job_workflow_for(
    topic: str, workflow: Workflow | None = None, providers: JobProviders | None = None
) -> Workflow:
    chosen = workflow or template()
    if providers is not None and "voice" in providers.model_fields_set:
        chosen = with_params(chosen, "voice", provider=providers.voice)
    return with_params(chosen, "topic", text=topic)


@dataclass(frozen=True)
class JobRecord:
    id: str
    topic: str
    status: JobStatus
    created_at: str
    providers: str


@dataclass(frozen=True)
class NodeRun:
    id: str
    type: str
    status: StepStatus
    scenes_done: int
    scenes_total: int | None
    seconds: float | None
    peak_memory_mb: int | None
    error: str | None
    round: int | None


@dataclass(frozen=True)
class StoredJob:
    record: JobRecord
    nodes: list[NodeRun]
    definition: str | None


@dataclass(frozen=True)
class ClaimedJob:
    id: str
    topic: str
    providers: str
    definition: str | None


@dataclass(frozen=True)
class Scene:
    number: int
    narration: str
    image_prompt: str
    keyframe: str | None
    keyframe_version: int | None


@dataclass(frozen=True)
class JobState:
    status: JobStatus
    video: str | None


@dataclass(frozen=True)
class Job:
    record: JobRecord
    steps: list[NodeRun]
    scenes: list[Scene]
    state: JobState


@dataclass(frozen=True)
class JobListing:
    record: JobRecord
    state: JobState


@dataclass(frozen=True)
class StreamEvent:
    name: StreamEventName
    data: NodeRun | Scene | JobState


def steps_of(nodes: list[NodeRun]) -> list[NodeRun]:
    return [node for node in nodes if node.type != TOPIC_NODE_TYPE]


def state_of(status: JobStatus, video: str | None) -> JobState:
    return JobState(status=status, video=video if status == "done" else None)


def can_approve(status: JobStatus) -> bool:
    return status == "waiting"


def can_regenerate(status: JobStatus) -> bool:
    return status in REGENERABLE


def is_settled(status: JobStatus) -> bool:
    return status in SETTLED


def nodes_after_script(workflow: Workflow) -> list[str]:
    script = workflow.of_type("script")[0].id
    critics = {loop.critic for loop in loops(workflow)}
    return [
        node.id
        for node in workflow.nodes
        if node.id != script and node.id not in critics and reaches(workflow, script, node.id)
    ]
