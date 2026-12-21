from reelforge.modules.steps import GB, PEAK_LIMIT
from reelforge.modules.workflows.domain.check import WorkflowCheck, assess
from reelforge.modules.workflows.domain.graph import Draft


def check_workflow(draft: Draft) -> WorkflowCheck:
    return assess(draft, PEAK_LIMIT / GB)
