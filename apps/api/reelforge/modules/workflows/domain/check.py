from dataclasses import dataclass

from reelforge.modules.workflows.domain.graph import Draft, Node, Problem, node_of
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.domain.workflow import find_problems, model_of

MEASURED_GB = {
    "topic": 0.1,
    "review": 0.1,
    "ollama": 6.2,
    "qwen3-vl": 8.5,
    "flux2-klein": 8.6,
    "mflux": 10.8,
    "depth-anything": 1.8,
    "kokoro": 4.3,
    "whisper": 3.2,
    "parallax": 2.1,
    "ltx-video": 9.8,
    "assemble": 1.7,
}


@dataclass(frozen=True)
class Peak:
    node: str
    gb: float


@dataclass(frozen=True)
class WorkflowCheck:
    problems: list[Problem]
    peak: Peak | None
    limit_gb: float
    unmeasured: list[str]
    unused: list[str]


def assess(draft: Draft, limit_gb: float) -> WorkflowCheck:
    problems = find_problems(draft)
    known = [node for node in draft.nodes if node.type in NODE_TYPES]
    peaks = [Peak(node.id, gb) for node in known if (gb := measured_gb(node)) is not None]
    return WorkflowCheck(
        problems=problems,
        peak=max(peaks, key=lambda peak: peak.gb, default=None),
        limit_gb=limit_gb,
        unmeasured=[node.id for node in known if measured_gb(node) is None],
        unused=unused(draft, known),
    )


def measured_gb(node: Node) -> float | None:
    return MEASURED_GB.get(model_of(node) or str(node.params.get("provider", node.type)))


def unused(draft: Draft, known: list[Node]) -> list[str]:
    taken = {node_of(edge.source) for edge in draft.edges}
    return [
        node.id
        for node in known
        if node.id not in taken and "Video" not in NODE_TYPES[node.type].outputs.values()
    ]
