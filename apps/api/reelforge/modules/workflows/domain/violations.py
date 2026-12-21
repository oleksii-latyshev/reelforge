from dataclasses import dataclass


class RuleViolationError(ValueError):
    pass


@dataclass(frozen=True)
class MissingPort:
    node_id: str
    node_type: str
    kind: str
    port: str
    names: str


class DuplicateNoteError(RuleViolationError):
    def __init__(self) -> None:
        super().__init__("Two notes have the same id; each id must be unique.")


class ProviderKeyMissingError(RuleViolationError):
    def __init__(self, provider: str, key: str) -> None:
        super().__init__(
            f"The {provider} provider needs {key}, which is not set. "
            "Add it to .env (see .env.example) or choose a local provider."
        )


class UnknownNodeTypeError(RuleViolationError):
    def __init__(self, node_id: str, node_type: str, known: list[str]) -> None:
        super().__init__(
            f"Node '{node_id}' has the unknown type '{node_type}'; known types: {', '.join(known)}."
        )


class NodeParamsNotValidError(RuleViolationError):
    def __init__(self, node_id: str, node_type: str, detail: str) -> None:
        super().__init__(f"Node '{node_id}' ({node_type}): {detail}")


class EdgeNodeMissingError(RuleViolationError):
    def __init__(self, edge: object, node_id: str) -> None:
        super().__init__(f"Edge {edge} names the node '{node_id}', which does not exist.")


class EdgePortMissingError(RuleViolationError):
    def __init__(self, edge: object, missing: MissingPort) -> None:
        super().__init__(
            f"Edge {edge}: node '{missing.node_id}' ({missing.node_type}) "
            f"has no {missing.kind} '{missing.port}'; its {missing.kind}s: {missing.names}."
        )


class LoopWithoutLimitError(RuleViolationError):
    def __init__(self, nodes: str) -> None:
        super().__init__(
            f"The edges form a loop among the nodes {nodes}; give the edge back max_rounds "
            "or remove it."
        )
