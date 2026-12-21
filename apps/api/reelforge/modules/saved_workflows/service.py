from reelforge.modules.saved_workflows.domain import (
    SavedSummary,
    SavedWorkflow,
    free_name,
    is_same_name,
)
from reelforge.modules.saved_workflows.errors import (
    SavedWorkflowNotFoundError,
    WorkflowNameTakenError,
    WorkflowNotKeepableError,
)
from reelforge.modules.saved_workflows.ports import SavedWorkflowStore
from reelforge.workflow.model import Draft, WorkflowError
from reelforge.workflow.share import keepable


def checked(draft: Draft) -> Draft:
    try:
        return keepable(draft)
    except WorkflowError as error:
        raise WorkflowNotKeepableError(str(error)) from error


class SavedWorkflowService:
    def __init__(self, store: SavedWorkflowStore, built_in_name: str) -> None:
        self._store = store
        self._built_in_name = built_in_name

    def list_summaries(self) -> list[SavedSummary]:
        return self._store.list_summaries()

    def get(self, saved_id: str) -> SavedWorkflow:
        saved = self._store.find(saved_id)
        if saved is None:
            raise SavedWorkflowNotFoundError(saved_id)
        return saved

    def add(self, draft: Draft) -> SavedWorkflow:
        built_in_name = self._built_in_name

        def name_from_taken(taken: frozenset[str]) -> str:
            return free_name(draft.name, taken | {built_in_name})

        return self.get(self._store.add(checked(draft), name_from_taken))

    def replace(self, saved_id: str, draft: Draft) -> SavedWorkflow:
        kept = checked(draft)
        if is_same_name(kept.name, self._built_in_name):
            raise WorkflowNameTakenError(kept.name, is_built_in=True)
        if not self._store.replace(saved_id, kept):
            raise SavedWorkflowNotFoundError(saved_id)
        return self.get(saved_id)

    def delete(self, saved_id: str) -> None:
        if not self._store.delete(saved_id):
            raise SavedWorkflowNotFoundError(saved_id)
