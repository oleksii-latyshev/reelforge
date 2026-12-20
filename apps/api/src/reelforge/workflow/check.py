"""What a run of a workflow would meet, found without running it: problems, peak memory, waste.

One model is loaded at a time, so a workflow's peak memory is its heaviest step, not the sum.
"""

from dataclasses import dataclass

from reelforge.pipeline.manager import GB, PEAK_LIMIT
from reelforge.workflow.model import (
    Draft,
    Node,
    Problem,
    back_edge,
    find_problems,
    model_of,
    node_of,
)
from reelforge.workflow.nodes import NODE_TYPES

# The highest peak of a step over the real runs on the M1 Pro, in GB (1024³ bytes) rounded up, by
# the model it loads or, without one, by its type: docs/engineering/benchmarks.md › Peak memory by
# step. A step that is not here is reported as not measured; never add a number nobody measured.
MEASURED_GB = {
    "topic": 0.1,
    "ollama": 6.1,
    "mflux": 10.8,
    "depth-anything": 1.7,
    "kokoro": 4.3,
    "whisper": 3.2,
    "parallax": 1.5,
    "ltx-video": 9.8,
    "assemble": 0.7,
}


@dataclass(frozen=True)
class Peak:
    node: str
    gb: float


@dataclass(frozen=True)
class WorkflowCheck:
    problems: list[Problem]
    # The heaviest measured step; None when no step is measured.
    peak: Peak | None
    limit_gb: float
    # Nodes whose peak memory was never measured, so the real peak may be higher.
    unmeasured: list[str]
    # Nodes that run although no node takes their output, and it is not the video.
    unused: list[str]


def check_workflow(draft: Draft) -> WorkflowCheck:
    problems = find_problems(draft)
    if not problems and (back := back_edge(draft)):
        problems.append(back)
    known = [node for node in draft.nodes if node.type in NODE_TYPES]
    peaks = [Peak(node.id, gb) for node in known if (gb := measured_gb(node)) is not None]
    return WorkflowCheck(
        problems=problems,
        peak=max(peaks, key=lambda peak: peak.gb, default=None),
        limit_gb=PEAK_LIMIT / GB,
        unmeasured=[node.id for node in known if measured_gb(node) is None],
        unused=unused(draft, known),
    )


def measured_gb(node: Node) -> float | None:
    # Motion loads no model with a provider that renders on the CPU or in the cloud.
    return MEASURED_GB.get(model_of(node) or str(node.params.get("provider", node.type)))


def unused(draft: Draft, known: list[Node]) -> list[str]:
    taken = {node_of(edge.source) for edge in draft.edges}
    return [
        node.id
        for node in known
        if node.id not in taken and "Video" not in NODE_TYPES[node.type].outputs.values()
    ]
