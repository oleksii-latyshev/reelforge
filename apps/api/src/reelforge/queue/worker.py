"""The worker process: runs queued jobs through the pipeline, one job at a time.

`python -m reelforge.queue.worker` claims the next job (docs/architecture/overview.md › Life of a
job), runs `reelforge.cli.run_pipeline` in `jobs/<job-id>/` and writes each step's status, time and
peak memory to SQLite. A job left `running` by a stopped worker is claimed again first.
"""

import argparse
import json
import logging
import sqlite3
import time
from pathlib import Path
from typing import Any

from reelforge.cli import STEP_ERRORS, Providers, local_providers, run_pipeline
from reelforge.pipeline.manager import StepMetrics
from reelforge.pipeline.script import Script
from reelforge.queue import store

MB = 1024**2
POLL_SECONDS = 1.0
# A step error that is not one of STEP_ERRORS is a bug: people get this line, the log the traceback.
UNEXPECTED = "The step failed unexpectedly. Check the worker's terminal output, then press Retry."

log = logging.getLogger(__name__)


def run_next(db: sqlite3.Connection, jobs: Path, providers: Providers) -> bool:
    """Claim and run one job; False when no job waits."""
    claimed = store.claim(db)
    if claimed is None:
        return False
    job_id, topic = claimed
    job_dir = jobs / job_id
    running = ""  # the step that has started last

    def on_step(name: str, metrics: StepMetrics | None) -> None:
        nonlocal running
        if metrics is None:
            running = name
            store.update_step(
                db,
                job_id,
                name,
                status="running",
                scenes_done=0,
                seconds=None,
                peak_memory_mb=None,
                error=None,
            )
            return
        scenes = scene_count(job_dir)
        if name == "script":
            store.set_scenes_total(db, job_id, scenes)
        store.update_step(
            db,
            job_id,
            name,
            status="done",
            scenes_done=scenes if name in store.SCENE_STEPS else 0,
            seconds=metrics.seconds,
            peak_memory_mb=round(metrics.peak_bytes / MB),
        )

    log.info("Job %s started: %s", job_id, topic)
    try:
        run_pipeline(topic, job_dir, providers, log.info, on_step)
    except Exception as error:
        if not isinstance(error, STEP_ERRORS):
            log.exception("Job %s failed unexpectedly", job_id)
        if running:
            measured = failed_metrics(job_dir, running)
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
    return True


def scene_count(job_dir: Path) -> int:
    path = job_dir / "script" / "script.json"
    return len(Script.model_validate_json(path.read_text(encoding="utf-8")).scenes)


def failed_metrics(job_dir: Path, name: str) -> dict[str, Any]:
    """The time and peak memory `run_step` recorded for a failed step; empty if it recorded none
    (the model failed to load)."""
    path = job_dir / "metrics.json"
    if not path.exists():
        return {}
    step: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))["steps"].get(name, {})
    return step if step.get("status") == "failed" else {}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run queued Reelforge jobs, one at a time.")
    parser.add_argument(
        "--jobs", type=Path, default=Path("jobs"), help="folder for jobs and reelforge.db"
    )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")

    db = store.connect(args.jobs / "reelforge.db")
    providers = local_providers()
    log.info("Worker waiting for jobs in %s", args.jobs / "reelforge.db")
    while True:
        if not run_next(db, args.jobs, providers):
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    raise SystemExit(main())
