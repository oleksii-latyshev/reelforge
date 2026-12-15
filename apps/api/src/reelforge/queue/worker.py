"""The worker process: runs queued jobs through the pipeline, one job at a time.

`python -m reelforge.queue.worker` claims the next job (docs/architecture/overview.md › Life of a
job), runs `reelforge.cli.run_pipeline` in `jobs/<job-id>/` and writes each step's status, time and
peak memory to SQLite. A job left `running` by a stopped worker is claimed again first and
resumes from its first unfinished step.
"""

import argparse
import logging
import sqlite3
import time
from collections.abc import Callable
from pathlib import Path

from reelforge.cli import STEP_ERRORS, JobProviders, Providers, job_providers, run_pipeline
from reelforge.notify import notify_job
from reelforge.pipeline.job import finished
from reelforge.pipeline.manager import StepMetrics, read_metrics
from reelforge.pipeline.script import read_script
from reelforge.queue import store

MB = 1024**2
POLL_SECONDS = 1.0
# A step error that is not one of STEP_ERRORS is a bug: people get this line, the log the traceback.
UNEXPECTED = "The step failed unexpectedly. Check the worker's terminal output, then press Retry."

log = logging.getLogger(__name__)


def run_next(
    db: sqlite3.Connection, jobs: Path, providers: Callable[[JobProviders], Providers]
) -> bool:
    """Claim and run one job with the providers it chose; False when no job waits."""
    claimed = store.claim(db)
    if claimed is None:
        return False
    job_id, topic, chosen = claimed
    job_dir = jobs / job_id
    sync_steps(db, job_id, job_dir)
    running = ""  # the step that has started last

    def on_step(name: str, metrics: StepMetrics | None) -> None:
        nonlocal running
        if metrics is None:
            running = name
            store.update_step(db, job_id, name, status="running")
        else:
            mark_done(db, job_id, job_dir, name, metrics.seconds, metrics.peak_bytes)

    log.info("Job %s started: %s", job_id, topic)
    try:
        # The runner skips the steps the job folder shows finished (a restart or a retry).
        run_pipeline(
            topic, job_dir, providers(JobProviders.model_validate_json(chosen)), log.info, on_step
        )
    except Exception as error:
        if not isinstance(error, STEP_ERRORS):
            log.exception("Job %s failed unexpectedly", job_id)
        if running:
            # run_step records a failed step's time and peak memory, unless its model fails to load.
            measured = read_metrics(job_dir)["steps"].get(running, {})
            measured = measured if measured.get("status") == "failed" else {}
            store.update_step(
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


def sync_steps(db: sqlite3.Connection, job_id: str, job_dir: Path) -> None:
    """Make the steps match the job folder before a run: finished steps `done`, the rest `pending`.

    A worker stopped mid-step leaves that step `running`, and a retried job has a `failed` step.
    """
    recorded = read_metrics(job_dir)["steps"]
    for name in store.STEPS:
        if finished(job_dir, name):
            mark_done(
                db, job_id, job_dir, name, recorded[name]["seconds"], recorded[name]["peak_bytes"]
            )
        else:
            store.update_step(
                db,
                job_id,
                name,
                status="pending",
                scenes_done=0,
                seconds=None,
                peak_memory_mb=None,
                error=None,
            )


def mark_done(
    db: sqlite3.Connection, job_id: str, job_dir: Path, name: str, seconds: float, peak_bytes: int
) -> None:
    scenes = len(read_script(job_dir).scenes)
    if name == "script":
        store.set_scenes_total(db, job_id, scenes)
    store.update_step(
        db,
        job_id,
        name,
        status="done",
        scenes_done=scenes if name in store.SCENE_STEPS else 0,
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
        if not run_next(db, args.jobs, job_providers):
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    raise SystemExit(main())
