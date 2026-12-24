from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from reelforge.modules.steps import PROMPT, Critique, FrameCritique
from reelforge.modules.workflows.domain.node_types import NODE_TYPES, NodeType, PortType
from reelforge.modules.workflows.domain.params import provider_choices
from reelforge.modules.workflows.domain.providers import PROVIDERS, is_available
from reelforge.modules.workflows.domain.workflow import Workflow
from reelforge.modules.workflows.infra.templates import TEMPLATES, template

ANSWERS: dict[str, type[BaseModel]] = {
    "agent": Critique,
    "frame-critic": FrameCritique,
}
PARAM_PROMPTS: dict[tuple[str, str], str] = {("keyframes", "style"): PROMPT}


@dataclass(frozen=True)
class ProviderInfo:
    id: str
    title: str
    local: bool
    key: str | None
    available: bool
    live: bool


@dataclass(frozen=True)
class NodeTypeInfo:
    type: str
    title: str
    description: str
    inputs: dict[str, PortType]
    outputs: dict[str, PortType]
    loop_inputs: dict[str, PortType]
    params: dict[str, Any]
    providers: list[ProviderInfo]
    answer: dict[str, Any] | None


def params_schema(name: str, kind: NodeType) -> dict[str, Any]:
    schema = kind.params.model_json_schema()
    for (node_type, field), prompt in PARAM_PROMPTS.items():
        if node_type == name:
            schema["properties"][field]["prompt"] = prompt
    return schema


def describe(name: str, kind: NodeType) -> NodeTypeInfo:
    answer = ANSWERS.get(name)
    return NodeTypeInfo(
        type=name,
        title=kind.title,
        description=kind.description,
        inputs=kind.inputs,
        outputs=kind.outputs,
        loop_inputs=kind.loop_inputs,
        params=params_schema(name, kind),
        providers=[
            ProviderInfo(
                id=provider,
                title=PROVIDERS[provider].title,
                local=PROVIDERS[provider].local,
                key=PROVIDERS[provider].key,
                available=is_available(PROVIDERS[provider]),
                live=PROVIDERS[provider].live,
            )
            for provider in provider_choices(kind.params)
        ],
        answer=answer.model_json_schema() if answer else None,
    )


def node_types() -> list[NodeTypeInfo]:
    return [describe(name, kind) for name, kind in NODE_TYPES.items()]


def templates() -> list[tuple[str, Workflow]]:
    return [(name, template(name)) for name in TEMPLATES]
