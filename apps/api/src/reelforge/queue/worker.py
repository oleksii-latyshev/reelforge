"""The worker process: runs queued jobs through their workflow, one job at a time.

`python -m reelforge.queue.worker` claims the next job (docs/architecture/overview.md › Life of a
job), runs its workflow with `reelforge.workflow.engine.run_workflow` in `jobs/<job-id>/` and
writes each node's status, time and peak memory to SQLite. A job left `running` by a stopped worker
is claimed again first and resumes from its first unfinished node.
"""

import argparse
import logging
import sqlite3
import time
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from reelforge.cli import STEP_ERRORS, JobProviders, job_workflow_for
from reelforge.notify import notify_job
from reelforge.pipeline.manager import StepMetrics, read_metrics
from reelforge.pipeline.script import read_script, script_path
from reelforge.queue import store
from reelforge.workflow.engine import first_folder, plan, run_workflow
from reelforge.workflow.model import Workflow, WorkflowError, order, parse
from reelforge.workflow.nodes import NODE_TYPES
from reelforge.workflow.review import AwaitingReview

MB = 1024**2
POLL_SECONDS = 1.0
# A step error that is not one of STEP_ERRORS is a bug: people get this line, the log the traceback.
UNEXPECTED = "The step failed unexpectedly. Check the worker's terminal output, then press Retry."

Providers = Mapping[str, Callable[[], Any]]

log = logging.getLogger(__name__)


def run_next(db: sqlite3.Connection, jobs: Path, providers: Providers | None = None) -> bool:
    """Claim and run one job with its workflow; False when no job waits.

    `providers` replaces provider factories by id (tests use fakes); by default every node creates
    the provider its params name.
    """
    claimed = store.claim(db)
    if claimed is None:
        return False
    job_id, topic = claimed["id"], claimed["topic"]
    job_dir = jobs / job_id
    try:
        definition = claimed["definition"]
        workflow = job_workflow_for(
            topic,
            parse(definition) if definition else None,
            JobProviders.model_validate_json(claimed["providers"]),
        )
    except WorkflowError as error:
        # A cloud key was removed since the job was created, for example.
        rows = [row for row in store.get_nodes(db, job_id) if row["type"] != "topic"]
        if rows:
            store.update_node(db, job_id, rows[0]["node_id"], status="failed", error=str(error))
        store.finish_job(db, job_id, "failed")
        log.info("Job %s failed: %s", job_id, error)
        notify_job(db, job_id, job_dir)
        return True
    store.add_nodes(db, job_id, workflow)
    sync_nodes(db, job_id, job_dir, workflow)
    running = ""  # the node that has started last

    def on_node(node_id: str, metrics: StepMetrics | None) -> None:
        nonlocal running
        if metrics is None:
            running = node_id
            store.update_node(db, job_id, node_id, status="running")
        else:
            mark_done(db, job_id, job_dir, workflow, node_id, metrics.seconds, metrics.peak_bytes)

    def on_scenes(node_id: str, done: int) -> None:
        store.update_node(db, job_id, node_id, scenes_done=done)

    def on_round(node_id: str, number: int) -> None:
        store.update_node(db, job_id, node_id, round=number)

    log.info("Job %s started: %s", job_id, topic)
    try:
        # The engine skips the nodes whose outputs are current (a restart, a retry, a regenerate).
        run_workflow(workflow, job_dir, providers, log.info, on_node, on_scenes, on_round)
    except AwaitingReview as waiting:
        store.wait_for_review(db, job_id, waiting.node_id)
        log.info("Job %s waits for the script to be approved at %s", job_id, waiting.node_id)
    except Exception as error:
        if not isinstance(error, STEP_ERRORS):
            log.exception("Job %s failed unexpectedly", job_id)
        if running:
            # run_step records a failed node's time and peak memory, unless its model fails to load.
            measured = read_metrics(job_dir)["steps"].get(running, {})
            measured = measured if measured.get("status") == "failed" else {}
            store.update_node(
                db,
                job_id,
                running,
                status="failed",
                error=str(error) if isinstance(error, STEP_ERRORS) else UNEXPECTED,
                seconds=measured.get("seconds"),
                peak_memory_mb=round(measured["peak_bytes"] / MB) if measured else None,
            )
        store.finish_job(db, job_id, "failed")
        log.info("Job %s failed: %s", job_id, error)
    else:
        store.finish_job(db, job_id, "done")
        log.info("Job %s done", job_id)
    notify_job(db, job_id, job_dir)
    return True


def sync_nodes(db: sqlite3.Connection, job_id: str, job_dir: Path, workflow: Workflow) -> None:
    """Make the node runs match the job folder before a run: finished nodes `done`, the rest
    `pending`.

    A worker stopped mid-node leaves that node `running`, and a retried job has a `failed` node.
    """
    recorded = read_metrics(job_dir)["steps"]
    for node_id, finished in plan(workflow, job_dir).items():
        if finished:
            measured = recorded[node_id]
            mark_done(
                db, job_id, job_dir, workflow, node_id, measured["seconds"], measured["peak_bytes"]
            )
        else:
            store.update_node(
                db,
                job_id,
                node_id,
                status="pending",
                scenes_done=0,
                seconds=None,
                peak_memory_mb=None,
                error=None,
                round=None,
            )


def mark_done(
    db: sqlite3.Connection,
    job_id: str,
    job_dir: Path,
    workflow: Workflow,
    node_id: str,
    seconds: float,
    peak_bytes: int,
) -> None:
    folder = first_folder(workflow, "script", job_dir)
    scenes = len(read_script(folder).scenes) if folder and script_path(folder).exists() else 0
    per_scene = [node.id for node in order(workflow) if NODE_TYPES[node.type].suffix]
    if workflow.node(node_id).type == "script":
        store.set_scenes_total(db, job_id, per_scene, scenes)
    store.update_node(
        db,
        job_id,
        node_id,
        status="done",
        scenes_done=scenes if node_id in per_scene else 0,
        seconds=seconds,
        peak_memory_mb=round(peak_bytes / MB),
        error=None,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run queued Reelforge jobs, one at a time.")
    parser.add_argument(
        "--jobs", type=Path, default=Path("jobs"), help="folder for jobs and reelforge.db"
    )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")

    db = store.connect(args.jobs / "reelforge.db")
    log.info("Worker waiting for jobs in %s", args.jobs / "reelforge.db")
    while True:
        if not run_next(db, args.jobs):
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    raise SystemExit(main())
