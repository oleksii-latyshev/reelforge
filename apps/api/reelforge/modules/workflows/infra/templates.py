from functools import cache
from importlib import resources

from reelforge.modules.workflows.domain.workflow import Workflow

TEMPLATES = (
    "explainer-reel",
    "explainer-with-critic",
    "explainer-with-frame-critic",
    "explainer-with-both-critics",
)


@cache
def template_text(name: str) -> str:
    return (
        resources.files("reelforge.modules.workflows.infra") / "templates" / f"{name}.json"
    ).read_text("utf-8")


def template(name: str = "explainer-reel") -> Workflow:
    return Workflow.model_validate_json(template_text(name))
