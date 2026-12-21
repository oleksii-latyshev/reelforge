import argparse
import logging
import time
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from reelforge.cli import STEP_ERRORS, JobProviders, job_workflow_for
from reelforge.core import connect
from reelforge.modules.jobs import JobStore, SqliteJobStore, steps_of
from reelforge.notify import notify_job
from reelforge.pipeline.manager import StepMetrics, read_metrics
from reelforge.pipeline.script import read_script, script_path
from reelforge.workflow.engine import first_folder, plan, run_workflow
from reelforge.workflow.model import Workflow, WorkflowError, order, parse
from reelforge.workflow.nodes import NODE_TYPES
from reelforge.workflow.review import AwaitingReview

MB = 1024**2
POLL_SECONDS = 1.0
UNEXPECTED = "The step failed unexpectedly. Check the worker's terminal output, then press Retry."

Providers = Mapping[str, Callable[[], Any]]

log = logging.getLogger(__name__)


class JobRun:
    def __init__(self, store: JobStore, job_id: str, job_dir: Path, workflow: Workflow) -> None:
        self._store = store
        self._job_id = job_id
        self._job_dir = job_dir
        self._workflow = workflow
        self._running = ""

    def execute(self, providers: Providers | None) -> None:
        self._store.add_nodes(self._job_id, self._workflow)
        self.sync_nodes()
        try:
            run_workflow(
                self._workflow,
                self._job_dir,
                providers,
                log.info,
                self.on_node,
                self.on_scenes,
                self.on_round,
            )
        except AwaitingReview as waiting:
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


def run_next(store: JobStore, jobs: Path, providers: Providers | None = None) -> bool:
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
    notify_job(store, claimed.id, job_dir)
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run queued Reelforge jobs, one at a time.")
    parser.add_argument(
        "--jobs", type=Path, default=Path("jobs"), help="folder for jobs and reelforge.db"
    )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")

    database = args.jobs / "reelforge.db"
    store = SqliteJobStore(lambda: connect(database))
    log.info("Worker waiting for jobs in %s", database)
    while True:
        if not run_next(store, args.jobs):
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    raise SystemExit(main())
