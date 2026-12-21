from collections.abc import Callable
from typing import Protocol

from reelforge.modules.saved_workflows.domain import SavedSummary, SavedWorkflow
from reelforge.modules.workflows.domain.graph import Draft

type NameFromTaken = Callable[[frozenset[str]], str]


class SavedWorkflowStore(Protocol):
    def list_summaries(self) -> list[SavedSummary]: ...

    def find(self, saved_id: str) -> SavedWorkflow | None: ...

    def add(self, draft: Draft, name_from_taken: NameFromTaken) -> str: ...

    def replace(self, saved_id: str, draft: Draft) -> bool: ...

    def delete(self, saved_id: str) -> bool: ...
