from typing import Self

from pydantic import BaseModel

from reelforge.modules.saved_workflows.domain import SavedSummary, SavedWorkflow
from reelforge.modules.workflows import Draft


class SavedWorkflowSummaryBody(BaseModel):
    id: str
    name: str
    updated_at: str

    @classmethod
    def of(cls, summary: SavedSummary) -> Self:
        return cls(id=summary.id, name=summary.name, updated_at=summary.updated_at)


class SavedWorkflowBody(SavedWorkflowSummaryBody):
    workflow: Draft

    @classmethod
    def of_saved(cls, saved: SavedWorkflow) -> Self:
        summary = saved.summary
        return cls(
            id=summary.id, name=summary.name, updated_at=summary.updated_at, workflow=saved.workflow
        )
