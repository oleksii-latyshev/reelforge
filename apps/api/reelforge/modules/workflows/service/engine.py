from collections.abc import Callable
from pathlib import Path
from typing import Any

from reelforge.modules.steps import (
    GB,
    PEAK_LIMIT,
    Loaded,
    OnScene,
    StepMetrics,
    annotate,
    no_progress,
    read_metrics,
    run_step,
    write_atomic,
)
from reelforge.modules.workflows.domain.graph import Node
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.domain.workflow import Workflow, order
from reelforge.modules.workflows.errors import AwaitingReviewError, TopicMissingError
from reelforge.modules.workflows.infra.approvals import approved
from reelforge.modules.workflows.infra.providers import Providers, default_providers
from reelforge.modules.workflows.service.cache import Check, check, scene_keys
from reelforge.modules.workflows.service.context import Attempt, Job, Progress, Run
from reelforge.modules.workflows.service.layout import WORKFLOW_FILE, loop_of, video_file
from reelforge.modules.workflows.service.loops import run_loop
from reelforge.modules.workflows.service.runners import node_step


def prepare(job: Job, node: Node, scenes: int) -> None:
    kind = NODE_TYPES[node.type]
    folder = job.folder / node.id
    keys = scene_keys(job, node, scenes) if kind.suffix else None
    recorded = read_metrics(job.folder)["steps"].get(node.id, {}).get("scene_keys")
    if keys is not None and folder.exists():
        for path in folder.glob("scene-*"):
            number = int(path.name[6:8]) if path.name[6:8].isdigit() else 0
            changed = recorded is not None and (
                number > len(recorded) or recorded[number - 1] != keys[number - 1]
            )
            if number > scenes or changed:
                path.unlink()
    annotate(job.folder, node.id, status="running", key=None, scene_keys=keys)


def scene_counter(
    node: Node, job_dir: Path, scenes: int, on_scenes: Callable[[str, int], None]
) -> OnScene:
    if NODE_TYPES[node.type].suffix is None:
        return no_progress
    files = [job_dir / node.id / name for name in NODE_TYPES[node.type].outputs_for(scenes)]
    return lambda: on_scenes(node.id, sum(file.exists() for file in files))


def awaits_approval(job: Job, node: Node) -> bool:
    return not approved(job.inputs(node)["script"], job.folder / node.id)


def skip_finished(job: Job, node: Node, state: Check, progress: Progress) -> None:
    if state.adopted:
        per_scene = NODE_TYPES[node.type].suffix is not None
        keys = scene_keys(job, node, state.scenes)
        annotate(job.folder, node.id, key=state.key, scene_keys=keys if per_scene else None)
    recorded = read_metrics(job.folder)["steps"][node.id]
    progress.on_node(node.id, StepMetrics("done", recorded["seconds"], recorded["peak_bytes"]))


def run_node(job: Job, node: Node, state: Check, run: Run) -> StepMetrics:
    progress = run.progress
    progress.on_node(node.id, None)
    prepare(job, node, state.scenes)
    on_scene = scene_counter(node, job.folder, state.scenes, progress.on_scenes)
    on_scene()
    step = node_step(job, node, run.factories, Attempt(on_scene))
    metrics = run_step(step, job.folder, run.loaded)
    annotate(job.folder, node.id, key=state.key)
    progress.on_node(node.id, metrics)
    return metrics


def report_done(prefix: str, metrics: StepMetrics, progress: Progress) -> None:
    seconds, peak = metrics.seconds, metrics.peak_bytes
    progress.report(f"{prefix} done in {seconds:.1f} s, peak {peak / GB:.1f} GB")
    if peak > PEAK_LIMIT:
        progress.report(f"{prefix} went over the {PEAK_LIMIT / GB:.0f} GB peak-memory limit")


def run_workflow(
    workflow: Workflow,
    job_dir: Path,
    providers: Providers | None = None,
    progress: Progress | None = None,
) -> Path | None:
    progress = progress or Progress()
    for node in workflow.of_type("topic"):
        if not node.params["text"].strip():
            raise TopicMissingError(node.id)
    factories: dict[str, Callable[[], Any]] = {**default_providers(), **(providers or {})}
    job_dir.mkdir(parents=True, exist_ok=True)
    write_atomic(job_dir / WORKFLOW_FILE, workflow.model_dump_json(by_alias=True, indent=2) + "\n")
    job = Job(workflow, job_dir)
    run = Run(factories, Loaded(), progress)
    plan_order = order(workflow)
    in_loop = loop_of(workflow)
    try:
        for number, node in enumerate(plan_order, start=1):
            prefix = f"[{number}/{len(plan_order)}] {node.id}"
            loop = in_loop.get(node.id)
            if loop is not None:
                if node.id == loop.writer:
                    run_loop(job, loop, run)
                continue
            state = check(job, node)
            if not state.hit and node.type == "review" and awaits_approval(job, node):
                progress.report(f"{prefix} waits for the script to be approved")
                raise AwaitingReviewError(node.id)
            if state.hit:
                skip_finished(job, node, state, progress)
                progress.report(f"{prefix} already done")
                continue
            progress.report(prefix)
            report_done(prefix, run_node(job, node, state, run), progress)
    finally:
        run.loaded.release()
    return video_file(workflow, job_dir)
