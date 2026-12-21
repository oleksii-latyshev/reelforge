"""Workflows that are kept or come from a file: checked like a run, but they may be unfinished.

A saved or imported workflow may miss an input or a cloud key, which the canvas shows. Anything this
Reelforge does not know (a step, a model, a setting) is refused, so nothing unknown is ever stored
and a saved workflow cannot carry a key or a path in a setting of its own.
"""

from pydantic import ValidationError

from reelforge.workflow.model import Draft, WorkflowError, find_problems, first_error
from reelforge.workflow.nodes import NODE_TYPES, provider_choices

MAX_FILE_KB = 256
MAX_STEPS = 100
MAX_EDGES = 500
MAX_NOTES = 100

TOO_LARGE = f"The file is larger than {MAX_FILE_KB} KB, so it is not a workflow. Choose another."


def read_file(data: bytes) -> Draft:
    """A workflow from an untrusted `workflow.json`; WorkflowError says what is wrong."""
    if len(data) > MAX_FILE_KB * 1024:
        raise WorkflowError(TOO_LARGE)
    try:
        draft = Draft.model_validate_json(data)
    except ValidationError as error:
        raise WorkflowError(shape_error(error)) from None
    return keepable(draft)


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
    """The draft with every param filled in, or WorkflowError when Reelforge cannot show it."""
    draft.name = draft.name.strip()
    if not draft.name:
        raise WorkflowError("The workflow has no name. Enter one and try again.")
    for items, limit, what in (
        (draft.nodes, MAX_STEPS, "steps"),
        (draft.edges, MAX_EDGES, "connections"),
        (draft.notes, MAX_NOTES, "notes"),
    ):
        if len(items) > limit:
            raise WorkflowError(f"The workflow has more than {limit} {what}. Remove some.")
    for node in draft.nodes:
        if node.type not in NODE_TYPES:
            raise WorkflowError(
                f"This Reelforge has no step '{node.type}', used in the workflow as '{node.id}'. "
                "Update Reelforge, or replace the step where the workflow was made."
            )
        provider = node.params.get("provider")
        if provider is not None and provider not in provider_choices(NODE_TYPES[node.type].params):
            raise WorkflowError(
                f"This Reelforge has no model '{provider}' for the step '{node.id}'. "
                "Update Reelforge, or choose another model where the workflow was made."
            )
    for problem in find_problems(draft, keys=False):
        # Without steps or with an input to connect it is only unfinished.
        if draft.nodes and problem.port is None:
            raise WorkflowError(f"The workflow is not valid: {problem.message}")
    return draft
