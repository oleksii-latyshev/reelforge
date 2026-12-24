from collections.abc import Iterable
from pathlib import Path
from typing import Literal, Protocol, TypedDict, Unpack

from reelforge.modules.jobs.domain import (
    ClaimedJob,
    NodeRun,
    Scene,
    StepStatus,
    StoredJob,
)
from reelforge.modules.workflows import Workflow


class NodeUpdate(TypedDict, total=False):
    status: StepStatus
    scenes_done: int
    seconds: float | None
    peak_memory_mb: int | None
    error: str | None
    round: int | None


class JobStore(Protocol):
    def create(self, topic: str, providers: str, workflow: Workflow | None) -> str: ...

    def create_batch(
        self, topics: Iterable[str], providers: str, workflow: Workflow | None
    ) -> list[str]: ...

    def find(self, job_id: str) -> StoredJob | None: ...

    def list_recent(self, limit: int) -> list[StoredJob]: ...

    def node_runs(self, job_id: str) -> list[NodeRun]: ...

    def retry(self, job_id: str) -> bool: ...

    def approve_review(self, job_id: str) -> bool: ...

    def requeue(self, job_id: str, node_ids: Iterable[str]) -> bool: ...

    def claim(self) -> ClaimedJob | None: ...

    def add_nodes(self, job_id: str, workflow: Workflow) -> None: ...

    def update_node(self, job_id: str, node_id: str, **fields: Unpack[NodeUpdate]) -> None: ...

    def set_scenes_total(self, job_id: str, node_ids: Iterable[str], total: int) -> None: ...

    def wait_for_review(self, job_id: str, node_id: str) -> None: ...

    def finish(self, job_id: str, status: Literal["done", "failed"]) -> None: ...


class SceneReader(Protocol):
    @property
    def video(self) -> str | None: ...

    def read(self) -> list[Scene]: ...


class JobFolders(Protocol):
    def open(self, job_id: str, workflow: Workflow) -> SceneReader: ...

    def approve(self, job_id: str) -> None: ...

    def regenerate_scene(self, job_id: str, number: int, image_prompt: str | None) -> None: ...

    def start_over(self, job_id: str, node_ids: Iterable[str]) -> None: ...

    def resolve_file(self, job_id: str, path: str) -> Path | None: ...
