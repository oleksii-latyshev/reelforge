import json
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from reelforge.modules.workflows.domain.violations import DuplicateNoteError

NODE_ID = r"^[a-z][a-z0-9-]{0,39}$"
PORT_REF = r"^[a-z][a-z0-9-]{0,39}\.[a-z][a-z0-9_]{0,39}$"
MAX_NOTE = 1000
FAR = 100_000


class Position(BaseModel):
    model_config = ConfigDict(extra="forbid")

    x: float = Field(default=0, ge=-FAR, le=FAR, allow_inf_nan=False)
    y: float = Field(default=0, ge=-FAR, le=FAR, allow_inf_nan=False)


class Node(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=NODE_ID)
    type: str
    params: dict[str, Any] = {}
    position: Position = Position()


class Note(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=NODE_ID)
    text: str = Field("", max_length=MAX_NOTE)
    position: Position = Position()


class Edge(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    source: str = Field(alias="from", pattern=PORT_REF)
    target: str = Field(alias="to", pattern=PORT_REF)
    max_rounds: int | None = Field(None, ge=1, le=100)

    def __str__(self) -> str:
        return f"{self.source} → {self.target}"


@dataclass(frozen=True)
class Problem:
    message: str
    node: str | None = None
    port: str | None = None


def node_of(ref: str) -> str:
    return ref.split(".", maxsplit=1)[0]


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int = Field(1, ge=1, le=1)
    name: str = Field(min_length=1, max_length=100)
    nodes: list[Node]
    edges: list[Edge] = []
    notes: list[Note] = []

    @field_validator("notes")
    @classmethod
    def unique_notes(cls, notes: list[Note]) -> list[Note]:
        if len({note.id for note in notes}) < len(notes):
            raise DuplicateNoteError
        return notes

    def node(self, node_id: str) -> Node:
        return next(node for node in self.nodes if node.id == node_id)

    def inputs(self, node: Node) -> dict[str, str]:
        return {
            edge.target.split(".")[1]: node_of(edge.source)
            for edge in self.edges
            if edge.max_rounds is None and node_of(edge.target) == node.id
        }

    def of_type(self, node_type: str) -> list[Node]:
        return [node for node in self.nodes if node.type == node_type]


@dataclass(frozen=True)
class Loop:
    writer: str
    critic: str
    max_rounds: int


def loops(workflow: Draft) -> list[Loop]:
    return [
        Loop(node_of(edge.target), node_of(edge.source), edge.max_rounds)
        for edge in workflow.edges
        if edge.max_rounds is not None
    ]


def script_critics(workflow: Draft) -> set[str]:
    return {loop.critic for loop in loops(workflow) if workflow.node(loop.writer).type == "script"}


def reaches(workflow: Draft, start: str, goal: str) -> bool:
    seen, stack = set(), [start]
    while stack:
        current = stack.pop()
        if current == goal:
            return True
        if current not in seen:
            seen.add(current)
            stack += [
                node_of(edge.target)
                for edge in workflow.edges
                if edge.max_rounds is None and node_of(edge.source) == current
            ]
    return False


def redone_from(workflow: Draft, start: str) -> list[str]:
    redone, stack = set(), [start]
    while stack:
        current = stack.pop()
        if current not in redone:
            redone.add(current)
            stack += [
                node_of(edge.target) for edge in workflow.edges if node_of(edge.source) == current
            ]
    return [node.id for node in workflow.nodes if node.id in redone]


def canonical(workflow: Draft) -> str:
    return json.dumps(workflow.model_dump(mode="json", by_alias=True), sort_keys=True)
