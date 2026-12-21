from pydantic import ValidationError

from reelforge.modules.workflows.domain.workflow import Workflow, first_error
from reelforge.modules.workflows.errors import WorkflowNotValidError


def parse(text: str | bytes) -> Workflow:
    try:
        return Workflow.model_validate_json(text)
    except ValidationError as error:
        raise WorkflowNotValidError(first_error(error)) from None


def with_params(workflow: Workflow, node_type: str, **values: object) -> Workflow:
    data = workflow.model_dump(mode="json", by_alias=True)
    for node in data["nodes"]:
        if node["type"] == node_type:
            node["params"] = {**node["params"], **values}
    try:
        return Workflow.model_validate(data)
    except ValidationError as error:
        raise WorkflowNotValidError(first_error(error)) from None
