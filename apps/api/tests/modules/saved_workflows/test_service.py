from collections.abc import Callable

import pytest

from reelforge.modules.saved_workflows.errors import (
    SavedWorkflowNotFoundError,
    WorkflowNameTakenError,
    WorkflowNotKeepableError,
)
from reelforge.modules.saved_workflows.service import SavedWorkflowService
from tests.modules.saved_workflows.builders import a_draft
from tests.modules.saved_workflows.fakes import InMemorySavedWorkflowStore

BUILT_IN_NAME = "Explainer reel"


@pytest.fixture
def service() -> SavedWorkflowService:
    return SavedWorkflowService(InMemorySavedWorkflowStore(), built_in_name=BUILT_IN_NAME)


def test_a_workflow_named_like_the_built_in_one_is_saved_under_a_number(
    service: SavedWorkflowService,
) -> None:
    saved = service.add(a_draft("explainer reel"))

    assert saved.summary.name == "explainer reel 2"


def test_renaming_to_the_built_in_name_is_refused(service: SavedWorkflowService) -> None:
    saved = service.add(a_draft("Reel"))

    with pytest.raises(WorkflowNameTakenError):
        service.replace(saved.summary.id, a_draft(BUILT_IN_NAME))


def test_renaming_to_a_taken_name_is_refused(service: SavedWorkflowService) -> None:
    service.add(a_draft("Other"))
    saved = service.add(a_draft("Reel"))

    with pytest.raises(WorkflowNameTakenError):
        service.replace(saved.summary.id, a_draft("other"))


def test_a_workflow_without_a_name_is_not_kept(service: SavedWorkflowService) -> None:
    with pytest.raises(WorkflowNotKeepableError):
        service.add(a_draft("   "))


@pytest.mark.parametrize("action", ["get", "replace", "delete"])
def test_an_unknown_workflow_is_not_found(service: SavedWorkflowService, action: str) -> None:
    calls: dict[str, Callable[[], object]] = {
        "get": lambda: service.get("missing"),
        "replace": lambda: service.replace("missing", a_draft()),
        "delete": lambda: service.delete("missing"),
    }

    with pytest.raises(SavedWorkflowNotFoundError):
        calls[action]()
