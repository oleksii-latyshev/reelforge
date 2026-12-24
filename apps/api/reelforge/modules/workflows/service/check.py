from reelforge.core import GB, this_mac
from reelforge.modules.workflows.domain.check import WorkflowCheck, assess
from reelforge.modules.workflows.domain.graph import Draft


def check_workflow(draft: Draft) -> WorkflowCheck:
    return assess(draft, this_mac().peak_limit / GB)
