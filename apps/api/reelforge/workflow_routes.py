import os
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from reelforge.workflow.check import WorkflowCheck, check_workflow
from reelforge.workflow.model import TEMPLATES, Draft, Workflow, WorkflowError, template
from reelforge.workflow.nodes import NODE_TYPES, PROVIDERS, PortType, provider_choices
from reelforge.workflow.share import MAX_FILE_KB, TOO_LARGE, read_file


class ProviderModel(BaseModel):
    id: str
    title: str
    local: bool
    key: str | None
    available: bool
    live: bool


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


class TemplateModel(BaseModel):
    id: str
    workflow: Workflow


def node_types() -> list[NodeTypeModel]:
    return [
        NodeTypeModel(
            type=name,
            title=kind.title,
            description=kind.description,
            inputs=kind.inputs,
            outputs=kind.outputs,
            loop_inputs=kind.loop_inputs,
            params=kind.params.model_json_schema(),
            answer=kind.answer.model_json_schema() if kind.answer else None,
            providers=[
                ProviderModel(
                    id=provider,
                    title=PROVIDERS[provider].title,
                    local=PROVIDERS[provider].local,
                    key=PROVIDERS[provider].key,
                    available=PROVIDERS[provider].local
                    or bool(os.environ.get(PROVIDERS[provider].key or "")),
                    live=PROVIDERS[provider].live,
                )
                for provider in provider_choices(kind.params)
            ],
        )
        for name, kind in NODE_TYPES.items()
    ]


def workflow_routes() -> APIRouter:
    router = APIRouter(prefix="/api")

    @router.get("/nodes")
    def nodes() -> list[NodeTypeModel]:
        return node_types()

    @router.get("/workflows/templates")
    def templates() -> list[TemplateModel]:
        return [TemplateModel(id=name, workflow=template(name)) for name in TEMPLATES]

    @router.post("/workflows/check")
    def check(workflow: Draft) -> WorkflowCheck:
        return check_workflow(workflow)

    @router.post("/workflows/import")
    async def import_file(request: Request) -> Draft:
        data = b""
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_FILE_KB * 1024:
                raise HTTPException(413, TOO_LARGE)
        try:
            return read_file(data)
        except WorkflowError as error:
            raise HTTPException(422, str(error)) from error

    return router
