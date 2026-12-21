from typing import Any, Self

from pydantic import BaseModel

from reelforge.modules.workflows.domain.node_types import PortType
from reelforge.modules.workflows.domain.workflow import Workflow
from reelforge.modules.workflows.service.catalog import NodeTypeInfo, ProviderInfo


class ProviderModel(BaseModel):
    id: str
    title: str
    local: bool
    key: str | None
    available: bool
    live: bool

    @classmethod
    def of(cls, info: ProviderInfo) -> Self:
        return cls(
            id=info.id,
            title=info.title,
            local=info.local,
            key=info.key,
            available=info.available,
            live=info.live,
        )


class NodeTypeModel(BaseModel):
    type: str
    title: str
    description: str
    inputs: dict[str, PortType]
    outputs: dict[str, PortType]
    loop_inputs: dict[str, PortType] = {}
    params: dict[str, Any]
    providers: list[ProviderModel]
    answer: dict[str, Any] | None = None

    @classmethod
    def of(cls, info: NodeTypeInfo) -> Self:
        return cls(
            type=info.type,
            title=info.title,
            description=info.description,
            inputs=info.inputs,
            outputs=info.outputs,
            loop_inputs=info.loop_inputs,
            params=info.params,
            providers=[ProviderModel.of(provider) for provider in info.providers],
            answer=info.answer,
        )


class TemplateModel(BaseModel):
    id: str
    workflow: Workflow
