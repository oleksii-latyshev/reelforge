from dataclasses import dataclass

from reelforge.modules.workflows.domain.graph import Draft

MAX_NAME_LENGTH = 100


@dataclass(frozen=True)
class SavedSummary:
    id: str
    name: str
    updated_at: str


@dataclass(frozen=True)
class SavedWorkflow:
    summary: SavedSummary
    workflow: Draft


def is_same_name(name: str, other: str) -> bool:
    return name.casefold() == other.casefold()


def free_name(name: str, taken: frozenset[str]) -> str:
    taken_folded = {other.casefold() for other in taken}
    number, candidate = 1, name
    while candidate.casefold() in taken_folded:
        number += 1
        ending = f" {number}"
        candidate = name[: MAX_NAME_LENGTH - len(ending)] + ending
    return candidate
