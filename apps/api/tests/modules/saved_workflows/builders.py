from typing import Any

from reelforge.modules.workflows import Draft, template

A_NOTE = {"id": "note-1", "text": "Slow step", "position": {"x": 0, "y": 320}}


def a_workflow_body(name: str = "Reel", **changes: object) -> dict[str, Any]:
    body = template().model_dump(mode="json", by_alias=True)
    return {**body, "name": name, **changes}


def a_draft(name: str = "Reel", **changes: object) -> Draft:
    return Draft.model_validate(a_workflow_body(name, **changes))
