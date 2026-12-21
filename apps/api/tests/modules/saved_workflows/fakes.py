from itertools import count

from reelforge.modules.saved_workflows.domain import SavedSummary, SavedWorkflow, is_same_name
from reelforge.modules.saved_workflows.errors import WorkflowNameTakenError
from reelforge.modules.saved_workflows.ports import NameFromTaken
from reelforge.modules.workflows import Draft

FAKE_UPDATED_AT = "2026-01-01T00:00:00.000Z"


class InMemorySavedWorkflowStore:
    def __init__(self) -> None:
        self.saved: dict[str, SavedWorkflow] = {}
        self._ids = count(1)

    def list_summaries(self) -> list[SavedSummary]:
        return [saved.summary for saved in reversed(self.saved.values())]

    def find(self, saved_id: str) -> SavedWorkflow | None:
        return self.saved.get(saved_id)

    def add(self, draft: Draft, name_from_taken: NameFromTaken) -> str:
        saved_id = f"saved-{next(self._ids)}"
        taken = frozenset(saved.summary.name for saved in self.saved.values())
        self._keep(saved_id, draft.model_copy(update={"name": name_from_taken(taken)}))
        return saved_id

    def replace(self, saved_id: str, draft: Draft) -> bool:
        if saved_id not in self.saved:
            return False
        others = (saved for key, saved in self.saved.items() if key != saved_id)
        if any(is_same_name(saved.summary.name, draft.name) for saved in others):
            raise WorkflowNameTakenError(draft.name, is_built_in=False)
        self._keep(saved_id, draft)
        return True

    def delete(self, saved_id: str) -> bool:
        return self.saved.pop(saved_id, None) is not None

    def _keep(self, saved_id: str, draft: Draft) -> None:
        summary = SavedSummary(id=saved_id, name=draft.name, updated_at=FAKE_UPDATED_AT)
        self.saved[saved_id] = SavedWorkflow(summary=summary, workflow=draft)
