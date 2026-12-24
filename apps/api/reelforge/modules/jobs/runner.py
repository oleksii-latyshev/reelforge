import logging
from collections.abc import Callable
from pathlib import Path

from reelforge.modules.jobs.domain import JobProviders, job_workflow_for, steps_of
from reelforge.modules.jobs.ports import JobStore
from reelforge.modules.steps import StepMetrics, read_metrics, read_script, script_path
from reelforge.modules.workflows import (
    NODE_TYPES,
    STEP_ERRORS,
    AwaitingReviewError,
    Progress,
    Providers,
    Workflow,
    WorkflowError,
    first_folder,
    order,
    parse,
    plan,
    run_workflow,
)

Finished = Callable[[str, Path], None]

MB = 1024**2
UNEXPECTED = "The step failed unexpectedly. Check the worker's terminal output, then press Retry."

log = logging.getLogger(__name__)


class JobRun:
    def __init__(self, store: JobStore, job_id: str, job_dir: Path, workflow: Workflow) -> None:
        self._store = store
        self._job_id = job_id
        self._job_dir = job_dir
        self._workflow = workflow
        self._running = ""

    def execute(self, providers: Providers) -> None:
        self._store.add_nodes(self._job_id, self._workflow)
        try:
            self.sync_nodes()
            progress = Progress(log.info, self.on_node, self.on_scenes, self.on_round)
            run_workflow(self._workflow, self._job_dir, providers, progress)
        except AwaitingReviewError as waiting:
            self._store.wait_for_review(self._job_id, waiting.node_id)
            log.info(
                "Job %s waits for the script to be approved at %s", self._job_id, waiting.node_id
            )
        except Exception as error:
            if not isinstance(error, STEP_ERRORS):
                log.exception("Job %s failed unexpectedly", self._job_id)
            self.fail_running_node(error)
            self._store.finish(self._job_id, "failed")
            log.info("Job %s failed: %s", self._job_id, error)
        else:
            self._store.finish(self._job_id, "done")
            log.info("Job %s done", self._job_id)

    def on_node(self, node_id: str, metrics: StepMetrics | None) -> None:
        if metrics is None:
            self._running = node_id
            self._store.update_node(self._job_id, node_id, status="running")
        else:
            self.mark_done(node_id, metrics.seconds, metrics.peak_bytes)

    def on_scenes(self, node_id: str, done: int) -> None:
        self._store.update_node(self._job_id, node_id, scenes_done=done)

    def on_round(self, node_id: str, number: int) -> None:
        self._store.update_node(self._job_id, node_id, round=number)

    def fail_running_node(self, error: Exception) -> None:
        if not self._running:
            return
        measured = read_metrics(self._job_dir)["steps"].get(self._running, {})
        measured = measured if measured.get("status") == "failed" else {}
        self._store.update_node(
            self._job_id,
            self._running,
            status="failed",
            error=str(error) if isinstance(error, STEP_ERRORS) else UNEXPECTED,
            seconds=measured.get("seconds"),
            peak_memory_mb=round(measured["peak_bytes"] / MB) if measured else None,
        )

    def sync_nodes(self) -> None:
        recorded = read_metrics(self._job_dir)["steps"]
        for node_id, finished in plan(self._workflow, self._job_dir).items():
            if finished:
                self.mark_done(
                    node_id, recorded[node_id]["seconds"], recorded[node_id]["peak_bytes"]
                )
            else:
                self._store.update_node(
                    self._job_id,
                    node_id,
                    status="pending",
                    scenes_done=0,
                    seconds=None,
                    peak_memory_mb=None,
                    error=None,
                    round=None,
                )

    def mark_done(self, node_id: str, seconds: float, peak_bytes: int) -> None:
        folder = first_folder(self._workflow, "script", self._job_dir)
        scenes = len(read_script(folder).scenes) if folder and script_path(folder).exists() else 0
        per_scene = [node.id for node in order(self._workflow) if NODE_TYPES[node.type].suffix]
        if self._workflow.node(node_id).type == "script":
            self._store.set_scenes_total(self._job_id, per_scene, scenes)
        self._store.update_node(
            self._job_id,
            node_id,
            status="done",
            scenes_done=scenes if node_id in per_scene else 0,
            seconds=seconds,
            peak_memory_mb=round(peak_bytes / MB),
            error=None,
        )


def fail_unbuildable(store: JobStore, job_id: str, error: WorkflowError) -> None:
    steps = steps_of(store.node_runs(job_id))
    if steps:
        store.update_node(job_id, steps[0].id, status="failed", error=str(error))
    store.finish(job_id, "failed")
    log.info("Job %s failed: %s", job_id, error)


def run_next(store: JobStore, jobs: Path, providers: Providers, finished: Finished) -> bool:
    claimed = store.claim()
    if claimed is None:
        return False
    job_dir = jobs / claimed.id
    try:
        workflow = job_workflow_for(
            claimed.topic,
            parse(claimed.definition) if claimed.definition else None,
            JobProviders.model_validate_json(claimed.providers),
        )
    except WorkflowError as error:
        fail_unbuildable(store, claimed.id, error)
    else:
        log.info("Job %s started: %s", claimed.id, claimed.topic)
        JobRun(store, claimed.id, job_dir, workflow).execute(providers)
    finished(claimed.id, job_dir)
    return True
