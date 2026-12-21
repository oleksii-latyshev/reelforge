from pydantic import ValidationError

from reelforge.modules.workflows.domain.graph import Draft
from reelforge.modules.workflows.domain.limits import (
    MAX_EDGES,
    MAX_FILE_KB,
    MAX_NOTES,
    MAX_STEPS,
)
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.domain.params import provider_choices
from reelforge.modules.workflows.domain.workflow import find_problems, first_error
from reelforge.modules.workflows.errors import (
    ModelUnknownError,
    StepUnknownError,
    WorkflowError,
    WorkflowFileNotValidError,
    WorkflowFileTooLargeError,
    WorkflowNotNamedError,
    WorkflowNotValidError,
    WorkflowTooBigError,
)


def read_file(data: bytes) -> Draft:
    if len(data) > MAX_FILE_KB * 1024:
        raise WorkflowFileTooLargeError
    try:
        draft = Draft.model_validate_json(data)
    except ValidationError as error:
        raise WorkflowFileNotValidError(shape_error(error)) from None
    try:
        return keepable(draft)
    except WorkflowError as error:
        raise WorkflowFileNotValidError(str(error)) from None


def shape_error(error: ValidationError) -> str:
    errors = error.errors()
    if any(found["type"] == "json_invalid" for found in errors):
        return (
            "This file is not JSON, so it is not a workflow. Choose a file exported by Reelforge."
        )
    newer = any(
        found["loc"] == ("version",) and found["type"] == "less_than_equal" for found in errors
    )
    if newer:
        return "This workflow was made by a newer Reelforge. Update Reelforge and import it again."
    if any(found["loc"] in ((), ("name",), ("nodes",)) for found in errors):
        return (
            "This file has no workflow in it: it needs a name and steps. "
            "Choose a file exported by Reelforge."
        )
    return f"The workflow in this file is not valid ({first_error(error)}). Export it again."


def keepable(draft: Draft) -> Draft:
    draft.name = draft.name.strip()
    if not draft.name:
        raise WorkflowNotNamedError
    for items, limit, what in (
        (draft.nodes, MAX_STEPS, "steps"),
        (draft.edges, MAX_EDGES, "connections"),
        (draft.notes, MAX_NOTES, "notes"),
    ):
        if len(items) > limit:
            raise WorkflowTooBigError(limit, what)
    for node in draft.nodes:
        if node.type not in NODE_TYPES:
            raise StepUnknownError(node.type, node.id)
        provider = node.params.get("provider")
        if provider is not None and provider not in provider_choices(NODE_TYPES[node.type].params):
            raise ModelUnknownError(provider, node.id)
    for problem in find_problems(draft, keys=False):
        if draft.nodes and problem.port is None:
            raise WorkflowNotValidError(problem.message)
    return draft
