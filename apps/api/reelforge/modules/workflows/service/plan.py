from pathlib import Path

from reelforge.modules.workflows.domain.workflow import Workflow, order
from reelforge.modules.workflows.service.cache import check, loop_hit
from reelforge.modules.workflows.service.context import Job
from reelforge.modules.workflows.service.layout import loop_of


def plan(workflow: Workflow, job_dir: Path) -> dict[str, bool]:
    job = Job(workflow, job_dir)
    in_loop = loop_of(workflow)
    finished: dict[str, bool] = {}
    for node in order(workflow):
        upstream = all(finished[source] for source in workflow.inputs(node).values())
        loop = in_loop.get(node.id)
        if not upstream:
            finished[node.id] = False
        elif loop is not None:
            finished[node.id] = loop_hit(job, loop)
        else:
            finished[node.id] = check(job, node).hit
    return finished
