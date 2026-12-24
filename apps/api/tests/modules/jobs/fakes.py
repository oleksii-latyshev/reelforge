from collections.abc import Callable, Iterable
from itertools import count
from pathlib import Path
from typing import Literal, Unpack

from reelforge.modules.jobs.domain import (
    ClaimedJob,
    JobRecord,
    JobStatus,
    NodeRun,
    Scene,
    StoredJob,
)
from reelforge.modules.jobs.ports import NodeUpdate
from reelforge.modules.workflows import Workflow, canonical, order, template

CREATED_AT = "2026-01-01T00:00:00.000Z"


class InMemoryJobStore:
    def __init__(self) -> None:
        self.records: dict[str, JobRecord] = {}
        self.nodes: dict[str, list[NodeRun]] = {}
        self.definitions: dict[str, str | None] = {}
        self._ids = count(1)

    def create(self, topic: str, providers: str, workflow: Workflow | None) -> str:
        job_id = f"job-{next(self._ids)}"
        chosen = workflow or template()
        self.records[job_id] = JobRecord(job_id, topic, "queued", CREATED_AT, providers)
        self.definitions[job_id] = canonical(chosen) if workflow else None
        self.add_nodes(job_id, chosen)
        return job_id

    def create_batch(
        self, topics: Iterable[str], providers: str, workflow: Workflow | None
    ) -> list[str]:
        return [self.create(topic, providers, workflow) for topic in topics]

    def find(self, job_id: str) -> StoredJob | None:
        record = self.records.get(job_id)
        if record is None:
            return None
        return StoredJob(record, list(self.nodes[job_id]), self.definitions[job_id])

    def list_recent(self, limit: int) -> list[StoredJob]:
        newest = list(reversed(self.records))[:limit]
        return [stored for job_id in newest if (stored := self.find(job_id))]

    def node_runs(self, job_id: str) -> list[NodeRun]:
        return list(self.nodes.get(job_id, []))

    def retry(self, job_id: str) -> bool:
        if self.records[job_id].status != "failed":
            return False
        self._set_status(job_id, "queued")
        self._reset(job_id, lambda node: node.status == "failed")
        return True

    def approve_review(self, job_id: str) -> bool:
        if self.records[job_id].status != "waiting":
            return False
        self._set_status(job_id, "queued")
        self._reset(job_id, lambda node: node.status == "waiting")
        return True

    def requeue(self, job_id: str, node_ids: Iterable[str]) -> bool:
        if self.records[job_id].status not in ("done", "failed"):
            return False
        self._set_status(job_id, "queued")
        redone = set(node_ids)
        self._reset(job_id, lambda node: node.id in redone or node.status == "failed")
        return True

    def claim(self) -> ClaimedJob | None:
        for record in self.records.values():
            if record.status in ("running", "queued"):
                self._set_status(record.id, "running")
                return ClaimedJob(
                    record.id, record.topic, record.providers, self.definitions[record.id]
                )
        return None

    def add_nodes(self, job_id: str, workflow: Workflow) -> None:
        known = {node.id for node in self.nodes.get(job_id, [])}
        added = [
            NodeRun(node.id, node.type, "pending", 0, None, None, None, None, None)
            for node in order(workflow)
            if node.id not in known
        ]
        self.nodes[job_id] = [*self.nodes.get(job_id, []), *added]

    def update_node(self, job_id: str, node_id: str, **fields: Unpack[NodeUpdate]) -> None:
        self.nodes[job_id] = [
            NodeRun(**{**node.__dict__, **fields}) if node.id == node_id else node
            for node in self.nodes[job_id]
        ]

    def set_scenes_total(self, job_id: str, node_ids: Iterable[str], total: int) -> None:
        targets = set(node_ids)
        self.nodes[job_id] = [
            NodeRun(**{**node.__dict__, "scenes_total": total}) if node.id in targets else node
            for node in self.nodes[job_id]
        ]

    def wait_for_review(self, job_id: str, node_id: str) -> None:
        self.update_node(job_id, node_id, status="waiting")
        self._set_status(job_id, "waiting")

    def finish(self, job_id: str, status: Literal["done", "failed"]) -> None:
        self._set_status(job_id, status)

    def _set_status(self, job_id: str, status: JobStatus) -> None:
        record = self.records[job_id]
        self.records[job_id] = JobRecord(
            record.id, record.topic, status, record.created_at, record.providers
        )

    def _reset(self, job_id: str, selected: Callable[[NodeRun], bool]) -> None:
        self.nodes[job_id] = [
            NodeRun(**{**node.__dict__, "status": "pending", "scenes_done": 0, "error": None})
            if selected(node)
            else node
            for node in self.nodes[job_id]
        ]


class FakeScenes:
    def __init__(self, scenes: list[Scene], video: str | None) -> None:
        self._scenes = scenes
        self.video = video

    def read(self) -> list[Scene]:
        return list(self._scenes)


class FakeFolders:
    def __init__(self) -> None:
        self.scenes: dict[str, list[Scene]] = {}
        self.files: dict[tuple[str, str], Path] = {}
        self.approved: list[str] = []
        self.regenerated: list[tuple[str, int, str | None]] = []
        self.started_over: list[tuple[str, list[str]]] = []

    def open(self, job_id: str, workflow: Workflow) -> FakeScenes:
        return FakeScenes(self.scenes.get(job_id, []), "assemble/final.mp4")

    def approve(self, job_id: str) -> None:
        self.approved.append(job_id)

    def regenerate_scene(self, job_id: str, number: int, image_prompt: str | None) -> None:
        self.regenerated.append((job_id, number, image_prompt))

    def start_over(self, job_id: str, node_ids: Iterable[str]) -> None:
        self.started_over.append((job_id, list(node_ids)))

    def resolve_file(self, job_id: str, path: str) -> Path | None:
        return self.files.get((job_id, path))
