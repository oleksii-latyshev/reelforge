from typing import Any, Self

from pydantic import ValidationError, model_validator

from reelforge.modules.workflows.domain.graph import Draft, Edge, Node, Problem, node_of
from reelforge.modules.workflows.domain.node_types import NODE_TYPES, PortType
from reelforge.modules.workflows.domain.violations import (
    EdgeNodeMissingError,
    EdgePortMissingError,
    LoopWithoutLimitError,
    MissingPort,
    NodeParamsNotValidError,
    UnknownNodeTypeError,
)


class Workflow(Draft):
    @model_validator(mode="after")
    def valid_graph(self) -> Self:
        problems = find_problems(self)
        if problems:
            raise ValueError(problems[0].message)
        return self


def find_problems(draft: Draft, *, keys: bool = True) -> list[Problem]:
    if not draft.nodes:
        return [Problem("The workflow has no steps. Add one.")]
    ids = [node.id for node in draft.nodes]
    duplicate = next((id for id in ids if ids.count(id) > 1), None)
    if duplicate:
        return [Problem(f"Two nodes have the id '{duplicate}'; each id must be unique.", duplicate)]
    problems: list[Problem] = []
    for node in draft.nodes:
        try:
            node.params = node_params(node, keys=keys)
        except ValueError as error:
            problems.append(Problem(str(error), node.id))
    if any(node.type not in NODE_TYPES for node in draft.nodes):
        return problems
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
    return problems if in_edges else problems + loop_problems(draft)


def edge_problems(draft: Draft) -> tuple[list[Problem], dict[str, Edge]]:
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
                "a loop goes back into the notes input of the step its critic judges. "
                "Remove max_rounds."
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
        problem
        for edge in draft.edges
        if edge.max_rounds is not None and (problem := loop_problem(draft, edge)) is not None
    ]


def loop_problem(draft: Draft, edge: Edge) -> Problem | None:
    writer = draft.node(node_of(edge.target))
    read = draft.inputs(draft.node(node_of(edge.source)))
    judged = next(iter(NODE_TYPES[writer.type].outputs))
    if read.get(judged) != writer.id:
        return Problem(
            f"Edge {edge}: a loop goes from a critic's notes back to the {writer.type} that critic "
            f"reads. Connect the critic's {judged} input to this {writer.type}, "
            "or remove the edge.",
            writer.id,
        )
    if "script" in draft.inputs(writer) and read["script"] != draft.inputs(writer)["script"]:
        return Problem(
            f"Edge {edge}: the critic must read the same script as {writer.id}. "
            "Connect both to one script.",
            node_of(edge.source),
            "script",
        )
    return None


def node_params(node: Node, *, keys: bool = True) -> dict[str, Any]:
    kind = NODE_TYPES.get(node.type)
    if kind is None:
        raise UnknownNodeTypeError(node.id, node.type, list(NODE_TYPES))
    try:
        params = kind.params.model_validate(node.params, context={"keys": keys})
        return params.model_dump(mode="json")
    except ValidationError as error:
        raise NodeParamsNotValidError(node.id, node.type, first_error(error)) from None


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
        raise EdgeNodeMissingError(edge, node_id)
    known = NODE_TYPES[node.type]
    ports = known.outputs if side == "outputs" else {**known.inputs, **known.loop_inputs}
    if port not in ports:
        names = ", ".join(ports) or "none"
        kind = "output" if side == "outputs" else "input"
        raise EdgePortMissingError(edge, MissingPort(node_id, node.type, kind, port, names))
    return ports[port]


def order(workflow: Draft) -> list[Node]:
    remaining = {node.id: len(workflow.inputs(node)) for node in workflow.nodes}
    ordered: list[Node] = []
    last_model: str | None = None
    while len(ordered) < len(workflow.nodes):
        ready = [node for node in workflow.nodes if remaining.get(node.id) == 0]
        if not ready:
            loop = ", ".join(node_id for node_id, count in remaining.items() if count > 0)
            raise LoopWithoutLimitError(loop)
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
