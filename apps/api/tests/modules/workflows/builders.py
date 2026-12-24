import json
import shutil
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from reelforge.modules.jobs import job_workflow_for
from reelforge.modules.workflows import Progress, Providers, Workflow, run_workflow
from tests.modules.workflows.fakes import TOPIC, Models, fakes

QUIET = Progress(report=lambda line: None)

needs_ffmpeg = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg is not installed",
)


def drawing(*keyframes: str, params: dict[str, Any] | None = None) -> Workflow:
    nodes: list[dict[str, Any]] = [
        {"id": "topic", "type": "topic", "params": {"text": TOPIC}},
        {"id": "script", "type": "script"},
    ]
    nodes += [{"id": id, "type": "keyframes", "params": params or {}} for id in keyframes]
    edges = [{"from": "topic.topic", "to": "script.topic"}]
    edges += [{"from": "script.script", "to": f"{id}.script"} for id in keyframes]
    return Workflow.model_validate({"name": "Drawing", "nodes": nodes, "edges": edges})


def counting(models: Models) -> tuple[Providers, Counter[str]]:
    created: Counter[str] = Counter()

    def make(name: str, factory: Any) -> Any:
        def create() -> Any:
            created[name] += 1
            return factory()

        return create

    return {name: make(name, factory) for name, factory in fakes(models).items()}, created


def critiqued(params: dict[str, Any] | None = None) -> Workflow:
    data = drawing().model_dump(mode="json", by_alias=True)
    data["nodes"].append({"id": "critic", "type": "agent", "params": params or {}})
    data["edges"].append({"from": "script.script", "to": "critic.script"})
    return Workflow.model_validate(data)


def looped(max_rounds: int = 3, critic: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "name": "Explainer with critic",
        "nodes": [
            {"id": "topic", "type": "topic", "params": {"text": TOPIC}},
            {"id": "script", "type": "script", "params": {"instructions": "Use a pirate."}},
            {"id": "critic", "type": "agent", "params": critic or {}},
        ],
        "edges": [
            {"from": "topic.topic", "to": "script.topic"},
            {"from": "script.script", "to": "critic.script"},
            {"from": "critic.notes", "to": "script.notes", "max_rounds": max_rounds},
        ],
    }


def critic_loop(max_rounds: int = 3) -> dict[str, Any]:
    return {
        "name": "Keyframes with critic",
        "nodes": [
            {"id": "topic", "type": "topic", "params": {"text": TOPIC}},
            {"id": "script", "type": "script"},
            {"id": "keyframes", "type": "keyframes"},
            {"id": "frame-critic", "type": "frame-critic"},
        ],
        "edges": [
            {"from": "topic.topic", "to": "script.topic"},
            {"from": "script.script", "to": "keyframes.script"},
            {"from": "script.script", "to": "frame-critic.script"},
            {"from": "keyframes.images", "to": "frame-critic.images"},
            {"from": "frame-critic.notes", "to": "keyframes.notes", "max_rounds": max_rounds},
        ],
    }


def reviewed() -> Workflow:
    return Workflow.model_validate(
        {
            "name": "Reviewed",
            "nodes": [
                {"id": "topic", "type": "topic", "params": {"text": TOPIC}},
                {"id": "script", "type": "script"},
                {"id": "review", "type": "review"},
                {"id": "critic", "type": "agent"},
            ],
            "edges": [
                {"from": "topic.topic", "to": "script.topic"},
                {"from": "script.script", "to": "review.script"},
                {"from": "review.script", "to": "critic.script"},
            ],
        }
    )


def run_pipeline(
    topic: str, job_dir: Path, providers: Providers, report: Callable[[str], None] = print
) -> Path:
    final = run_workflow(job_workflow_for(topic), job_dir, providers, Progress(report=report))
    assert final is not None
    return final


def outputs(job_dir: Path) -> dict[str, bytes]:
    return {
        path.relative_to(job_dir).as_posix(): path.read_bytes()
        for path in sorted(job_dir.rglob("*"))
        if path.is_file() and path.name != "metrics.json"
    }


def step_statuses(job_dir: Path) -> dict[str, str]:
    steps = json.loads((job_dir / "metrics.json").read_text())["steps"]
    return {name: step["status"] for name, step in steps.items()}
