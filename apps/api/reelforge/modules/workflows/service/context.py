from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from reelforge.modules.steps import (
    Feedback,
    FrameTurn,
    FrameVerdict,
    Loaded,
    OnScene,
    StepMetrics,
    no_progress,
)
from reelforge.modules.workflows.domain.graph import Node
from reelforge.modules.workflows.domain.workflow import Workflow
from reelforge.modules.workflows.infra.hashing import Hasher


@dataclass(frozen=True)
class Job:
    workflow: Workflow
    folder: Path
    hasher: Hasher = field(default_factory=Hasher)

    def inputs(self, node: Node) -> dict[str, Path]:
        return {port: self.folder / source for port, source in self.workflow.inputs(node).items()}


@dataclass(frozen=True)
class Progress:
    report: Callable[[str], None] = print
    on_node: Callable[[str, StepMetrics | None], None] = lambda _node_id, _metrics: None
    on_scenes: Callable[[str, int], None] = lambda _node_id, _done: None
    on_round: Callable[[str, int], None] = lambda _node_id, _number: None


@dataclass(frozen=True)
class Run:
    factories: Mapping[str, Callable[[], Any]]
    loaded: Loaded
    progress: Progress


@dataclass(frozen=True)
class Judging:
    turns: Sequence[FrameTurn]
    on_verdict: Callable[[FrameVerdict], None]


@dataclass(frozen=True)
class Attempt:
    on_scene: OnScene = no_progress
    feedback: Feedback | None = None
    seeds: Mapping[int, int] = field(default_factory=dict)
    judging: Judging | None = None
