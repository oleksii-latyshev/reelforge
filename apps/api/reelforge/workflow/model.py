"""`workflow.json`: nodes, their params and canvas position, and the typed edges between ports.

Validation (docs/architecture/pipeline.md › Workflows) checks every node's params against its type,
that each edge joins ports of the same type, that every input has exactly one edge into it and that
the edges form no loop. The one loop allowed is a critic's notes back into the loop input of the
script it reads, on an edge with `max_rounds`; the engine runs it round by round.
"""

import json
from dataclasses import dataclass
from functools import cache
from importlib import resources
from typing import Any, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
    model_validator,
)

from reelforge.workflow.nodes import NODE_TYPES, PortType

NODE_ID = r"^[a-z][a-z0-9-]{0,39}$"
PORT_REF = r"^[a-z][a-z0-9-]{0,39}\.[a-z][a-z0-9_]{0,39}$"
TEMPLATES = ("explainer-reel", "explainer-with-critic")
MAX_NOTE = 1000
# Far outside any real canvas; a larger number would make the rest of the graph a dot.
FAR = 100_000


class WorkflowError(Exception):
    """The workflow is not valid or cannot run as it is; the message says why and what to change."""


class Position(BaseModel):
    model_config = ConfigDict(extra="forbid")

    x: float = Field(default=0, ge=-FAR, le=FAR, allow_inf_nan=False)
    y: float = Field(default=0, ge=-FAR, le=FAR, allow_inf_nan=False)


class Node(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # The node's folder in the job: lower case, digits and hyphens.
    id: str = Field(pattern=NODE_ID)
    type: str
    params: dict[str, Any] = {}
    position: Position = Position()


class Note(BaseModel):
    """Text on the canvas. A run, its cache and the checks never read it."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=NODE_ID)
    text: str = Field("", max_length=MAX_NOTE)
    position: Position = Position()


class Edge(BaseModel):
    """From an output port to an input port, each written `node.port`."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    source: str = Field(alias="from", pattern=PORT_REF)
    target: str = Field(alias="to", pattern=PORT_REF)
    # Set only on an edge back to an earlier node: how many rounds the loop may run.
    max_rounds: int | None = Field(None, ge=1, le=100)

    def __str__(self) -> str:
        return f"{self.source} → {self.target}"


@dataclass(frozen=True)
class Problem:
    """Why a workflow cannot run; `node` and `port` name the place when there is one."""

    message: str
    node: str | None = None
    # An input of `node` with no edge into it.
    port: str | None = None


class Draft(BaseModel):
    """A workflow as it is drawn: its shape is right, but it may not be ready to run."""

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
            raise ValueError("Two notes have the same id; each id must be unique.")
        return notes

    def node(self, node_id: str) -> Node:
        return next(node for node in self.nodes if node.id == node_id)

    def inputs(self, node: Node) -> dict[str, str]:
        """Each input port of `node` and the id of the node its edge comes from."""
        return {
            edge.target.split(".")[1]: node_of(edge.source)
            for edge in self.edges
            if edge.max_rounds is None and node_of(edge.target) == node.id
        }

    def of_type(self, node_type: str) -> list[Node]:
        return [node for node in self.nodes if node.type == node_type]


class Workflow(Draft):
    """A workflow that can run: every rule of `find_problems` holds."""

    @model_validator(mode="after")
    def valid_graph(self) -> Self:
        problems = find_problems(self)
        if problems:
            raise ValueError(problems[0].message)
        return self


def find_problems(draft: Draft, keys: bool = True) -> list[Problem]:
    """Every rule the workflow breaks; also fills in the defaults of the nodes' params.

    Without `keys` a cloud provider may miss its key: the workflow is kept, not run.
    """
    if not draft.nodes:
        return [Problem("The workflow has no steps. Add one.")]
    ids = [node.id for node in draft.nodes]
    duplicate = next((id for id in ids if ids.count(id) > 1), None)
    if duplicate:
        return [Problem(f"Two nodes have the id '{duplicate}'; each id must be unique.", duplicate)]
    problems: list[Problem] = []
    for node in draft.nodes:
        try:
            node.params = node_params(node, keys)
        except ValueError as error:
            problems.append(Problem(str(error), node.id))
    if any(node.type not in NODE_TYPES for node in draft.nodes):
        return problems  # nothing is known about the ports of an unknown type
    in_edges, into = edge_problems(draft)
    problems += in_edges
    for node in draft.nodes:
        for port, kind in NODE_TYPES[node.type].inputs.items():
            if f"{node.id}.{port}" not in into:
                message = (
                    f"Input {node.id}.{port} ({kind}) is not connected; "
                    f"add an edge from a {kind} output."
                )
                problems.append(Problem(message, node.id, port))
    # A wrong edge can hide a loop or look like one, so the order is checked without any.
    return problems if in_edges else problems + loop_problems(draft)


def edge_problems(draft: Draft) -> tuple[list[Problem], dict[str, Edge]]:
    """The edges that join nothing, wrong types or a taken input; and the edge into each input."""
    nodes = {node.id: node for node in draft.nodes}
    problems: list[Problem] = []
    into: dict[str, Edge] = {}
    for edge in draft.edges:
        target = node_of(edge.target)
        place = target if target in nodes else None
        try:
            source_type = port_type(nodes, edge.source, "outputs", edge)
            target_type = port_type(nodes, edge.target, "inputs", edge)
        except ValueError as error:
            problems.append(Problem(str(error), place))
            continue
        loop_input = is_loop_input(nodes, edge.target)
        if source_type != target_type:
            message = (
                f"Edge {edge} joins {source_type} to {target_type}; "
                "an edge must join ports of the same type."
            )
            problems.append(Problem(message, place))
        elif loop_input and edge.max_rounds is None:
            message = (
                f"Input {edge.target} takes only a loop back from a critic; "
                f"give the edge {edge} max_rounds."
            )
            problems.append(Problem(message, place))
        elif not loop_input and edge.max_rounds is not None:
            message = (
                f"Edge {edge} has max_rounds, but {edge.target} is not a loop input; "
                "a loop goes back into the notes input of a script. Remove max_rounds."
            )
            problems.append(Problem(message, place))
        elif edge.target in into:
            message = (
                f"Input {edge.target} has two edges into it ({into[edge.target]} and "
                f"{edge}); an input takes one."
            )
            problems.append(Problem(message, place))
        into.setdefault(edge.target, edge)
    return problems, into


def is_loop_input(nodes: dict[str, Node], ref: str) -> bool:
    node_id, port = ref.split(".")
    node = nodes.get(node_id)
    return node is not None and port in NODE_TYPES[node.type].loop_inputs


def loop_problems(draft: Draft) -> list[Problem]:
    try:
        order(draft)
    except ValueError as error:
        return [Problem(str(error))]
    return [
        Problem(
            f"Edge {edge}: a loop goes from a critic's notes back to the script that critic "
            "reads. Connect the critic's script input to this script, or remove the edge.",
            node_of(edge.target),
        )
        for edge in draft.edges
        if edge.max_rounds is not None
        and draft.inputs(draft.node(node_of(edge.source))).get("script") != node_of(edge.target)
    ]


@dataclass(frozen=True)
class Loop:
    """A writer and the critic that reads its script and sends notes back, `max_rounds` times."""

    writer: str
    critic: str
    max_rounds: int


def loops(workflow: Draft) -> list[Loop]:
    return [
        Loop(node_of(edge.target), node_of(edge.source), edge.max_rounds)
        for edge in workflow.edges
        if edge.max_rounds is not None
    ]


def node_of(ref: str) -> str:
    return ref.split(".")[0]


def node_params(node: Node, keys: bool = True) -> dict[str, Any]:
    """The node's params validated by its type, with every default filled in."""
    kind = NODE_TYPES.get(node.type)
    if kind is None:
        raise ValueError(
            f"Node '{node.id}' has the unknown type '{node.type}'; "
            f"known types: {', '.join(NODE_TYPES)}."
        )
    try:
        params = kind.params.model_validate(node.params, context={"keys": keys})
        return params.model_dump(mode="json")
    except ValidationError as error:
        raise ValueError(f"Node '{node.id}' ({node.type}): {first_error(error)}") from None


def first_error(error: ValidationError) -> str:
    first = error.errors()[0]
    if first["type"] == "value_error":
        return str(first["ctx"]["error"])
    where = ".".join(str(part) for part in first["loc"])
    return f"{where}: {first['msg']}" if where else str(first["msg"])


def port_type(nodes: dict[str, Node], ref: str, side: str, edge: Edge) -> PortType:
    node_id, port = ref.split(".")
    node = nodes.get(node_id)
    if node is None:
        raise ValueError(f"Edge {edge} names the node '{node_id}', which does not exist.")
    known = NODE_TYPES[node.type]
    ports = known.outputs if side == "outputs" else {**known.inputs, **known.loop_inputs}
    if port not in ports:
        names = ", ".join(ports) or "none"
        kind = "output" if side == "outputs" else "input"
        raise ValueError(
            f"Edge {edge}: node '{node_id}' ({node.type}) has no {kind} '{port}'; "
            f"its {kind}s: {names}."
        )
    return ports[port]


def order(workflow: Draft) -> list[Node]:
    """Nodes in topological order over the edges without a round limit.

    Among the nodes that are ready, one that uses the model just scheduled comes first, so the two
    share one load; otherwise the node declared first.
    """
    remaining = {node.id: len(workflow.inputs(node)) for node in workflow.nodes}
    ordered: list[Node] = []
    last_model: str | None = None
    while len(ordered) < len(workflow.nodes):
        ready = [node for node in workflow.nodes if remaining.get(node.id) == 0]
        if not ready:
            loop = ", ".join(node_id for node_id, count in remaining.items() if count > 0)
            raise ValueError(
                f"The edges form a loop among the nodes {loop}; give the edge back max_rounds "
                "or remove it."
            )
        same = [node for node in ready if last_model and model_of(node) == last_model]
        chosen = (same or ready)[0]
        last_model = model_of(chosen)
        ordered.append(chosen)
        del remaining[chosen.id]
        for node in workflow.nodes:
            if node.id in remaining:
                remaining[node.id] -= list(workflow.inputs(node).values()).count(chosen.id)
    return ordered


def model_of(node: Node) -> str | None:
    kind = NODE_TYPES[node.type]
    return kind.model(kind.params.model_construct(**node.params))


def reaches(workflow: Draft, start: str, goal: str) -> bool:
    """Whether `goal` is `start` or downstream of it along edges without a round limit."""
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


@cache
def _template_text(name: str) -> str:
    return (resources.files("reelforge.workflow") / "templates" / f"{name}.json").read_text("utf-8")


def parse(text: str | bytes) -> Workflow:
    """Validate `workflow.json`; a problem raises WorkflowError with one line about it."""
    try:
        return Workflow.model_validate_json(text)
    except ValidationError as error:
        raise WorkflowError(f"The workflow is not valid: {first_error(error)}") from None


def template(name: str = "explainer-reel") -> Workflow:
    """A built-in template; `explainer-reel` is the seven steps of docs/architecture/pipeline.md."""
    return Workflow.model_validate_json(_template_text(name))


def with_params(workflow: Workflow, node_type: str, **values: Any) -> Workflow:
    """A copy with `values` set in the params of every node of `node_type`, validated again."""
    data = workflow.model_dump(mode="json", by_alias=True)
    for node in data["nodes"]:
        if node["type"] == node_type:
            node["params"] = {**node["params"], **values}
    try:
        return Workflow.model_validate(data)
    except ValidationError as error:
        raise WorkflowError(f"The workflow is not valid: {first_error(error)}") from None


def canonical(workflow: Draft) -> str:
    """The workflow as compact JSON with sorted keys: equal workflows give equal text."""
    return json.dumps(workflow.model_dump(mode="json", by_alias=True), sort_keys=True)
