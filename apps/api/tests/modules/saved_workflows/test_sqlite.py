from pathlib import Path

import pytest

from reelforge.modules.saved_workflows.domain import free_name
from reelforge.modules.saved_workflows.errors import WorkflowNameTakenError
from reelforge.modules.saved_workflows.infra.sqlite import SqliteSavedWorkflowStore
from reelforge.queue import store
from tests.modules.saved_workflows.builders import A_NOTE, a_draft


@pytest.fixture
def saved_store(tmp_path: Path) -> SqliteSavedWorkflowStore:
    path = tmp_path / "reelforge.db"
    return SqliteSavedWorkflowStore(lambda: store.connect(path))


def test_a_saved_workflow_is_found_with_its_notes(saved_store: SqliteSavedWorkflowStore) -> None:
    draft = a_draft("Night reel", notes=[A_NOTE])

    saved_id = saved_store.add(draft, lambda taken: free_name(draft.name, taken))

    found = saved_store.find(saved_id)
    assert found is not None
    assert (found.summary.name, found.workflow) == ("Night reel", draft)


def test_the_last_changed_workflow_is_listed_first(saved_store: SqliteSavedWorkflowStore) -> None:
    first = saved_store.add(a_draft("First"), lambda taken: "First")
    second = saved_store.add(a_draft("Second"), lambda taken: "Second")

    saved_store.replace(first, a_draft("First again"))

    assert [summary.id for summary in saved_store.list_summaries()] == [first, second]


def test_a_taken_name_is_refused_on_replace(saved_store: SqliteSavedWorkflowStore) -> None:
    saved_store.add(a_draft("Other"), lambda taken: "Other")
    saved_id = saved_store.add(a_draft("Reel"), lambda taken: "Reel")

    with pytest.raises(WorkflowNameTakenError):
        saved_store.replace(saved_id, a_draft("OTHER"))


def test_a_deleted_workflow_is_not_found(saved_store: SqliteSavedWorkflowStore) -> None:
    saved_id = saved_store.add(a_draft(), lambda taken: "Reel")

    assert saved_store.delete(saved_id)
    assert saved_store.find(saved_id) is None
    assert not saved_store.delete(saved_id)
