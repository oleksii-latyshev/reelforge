from pathlib import Path

from reelforge.core import GB, this_mac
from reelforge.modules.steps import (
    Loaded,
    StepMetrics,
    annotate,
    read_metrics,
    run_step,
    write_atomic,
)
from reelforge.modules.workflows.domain.graph import Node
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.domain.workflow import Workflow, order
from reelforge.modules.workflows.errors import AwaitingReviewError, TopicMissingError
from reelforge.modules.workflows.infra.approvals import approved
from reelforge.modules.workflows.infra.providers import Providers
from reelforge.modules.workflows.service.cache import Check, check, scene_keys
from reelforge.modules.workflows.service.context import Attempt, Job, Progress, Run
from reelforge.modules.workflows.service.frame_loop import run_frame_loop
from reelforge.modules.workflows.service.layout import WORKFLOW_FILE, loop_of, video_file
from reelforge.modules.workflows.service.loops import run_loop
from reelforge.modules.workflows.service.runners import node_step
from reelforge.modules.workflows.service.scenes import prepare, scene_counter

LOOPS = {"script": run_loop, "keyframes": run_frame_loop}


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
    limit = this_mac().peak_limit
    if peak > limit:
        progress.report(f"{prefix} went over the {limit / GB:.0f} GB peak-memory limit")


def run_workflow(
    workflow: Workflow,
    job_dir: Path,
    providers: Providers,
    progress: Progress | None = None,
) -> Path | None:
    progress = progress or Progress()
    for node in workflow.of_type("topic"):
        if not node.params["text"].strip():
            raise TopicMissingError(node.id)
    job_dir.mkdir(parents=True, exist_ok=True)
    write_atomic(job_dir / WORKFLOW_FILE, workflow.model_dump_json(by_alias=True, indent=2) + "\n")
    job = Job(workflow, job_dir)
    run = Run(providers, Loaded(), progress)
    plan_order = order(workflow)
    in_loop = loop_of(workflow)
    try:
        for number, node in enumerate(plan_order, start=1):
            prefix = f"[{number}/{len(plan_order)}] {node.id}"
            loop = in_loop.get(node.id)
            if loop is not None:
                if node.id == loop.writer:
                    LOOPS[node.type](job, loop, run)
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
