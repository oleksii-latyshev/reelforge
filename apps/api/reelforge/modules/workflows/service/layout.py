from pathlib import Path

from reelforge.modules.workflows.domain.graph import Loop, loops
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.domain.workflow import Workflow, order
from reelforge.modules.workflows.infra.templates import template
from reelforge.modules.workflows.service.documents import parse

WORKFLOW_FILE = "workflow.json"


def loop_of(workflow: Workflow) -> dict[str, Loop]:
    return {node_id: loop for loop in loops(workflow) for node_id in (loop.writer, loop.critic)}


def job_workflow(job_dir: Path) -> Workflow:
    path = job_dir / WORKFLOW_FILE
    if path.exists():
        return parse(path.read_text(encoding="utf-8"))
    return template()


def first_folder(workflow: Workflow, node_type: str, job_dir: Path) -> Path | None:
    nodes = workflow.of_type(node_type)
    return job_dir / nodes[0].id if nodes else None


def video_file(workflow: Workflow, job_dir: Path) -> Path | None:
    makers = [node for node in order(workflow) if "Video" in NODE_TYPES[node.type].outputs.values()]
    return job_dir / makers[-1].id / "final.mp4" if makers else None
