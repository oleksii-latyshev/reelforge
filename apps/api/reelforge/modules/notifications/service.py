import logging
import threading
from collections.abc import Sequence
from pathlib import Path

from reelforge.modules.jobs import JobStore, steps_of
from reelforge.modules.notifications.domain import EVENTS, JobEvent
from reelforge.modules.notifications.errors import JobNotFinishedError
from reelforge.modules.notifications.ports import Channel
from reelforge.modules.workflows import job_workflow, video_file

log = logging.getLogger(__name__)


def job_event(store: JobStore, job_id: str, job_dir: Path) -> JobEvent:
    stored = store.find(job_id)
    job = stored.record if stored else None
    status = job.status if job else None
    if job is None or status not in ("done", "failed", "waiting"):
        raise JobNotFinishedError(job_id)
    steps = steps_of(stored.nodes) if stored else []
    failed = next((step for step in steps if step.status == "failed"), None)
    seconds = [step.seconds for step in steps if step.seconds is not None]
    peaks = [step.peak_memory_mb for step in steps if step.peak_memory_mb is not None]
    video = video_file(job_workflow(job_dir), job_dir)
    has_video = status == "done" and video is not None and video.exists()
    return JobEvent(
        event=EVENTS[status],
        job_id=job_id,
        topic=job.topic,
        status=status,
        failed_step=failed.id if failed else None,
        error=failed.error if failed else None,
        video_path=str(video.resolve()) if video and has_video else None,
        video_url=(
            f"/api/jobs/{job_id}/files/{video.relative_to(job_dir).as_posix()}"
            if video and has_video
            else None
        ),
        seconds=round(sum(seconds), 1) if seconds else None,
        peak_memory_mb=max(peaks) if peaks else None,
    )


def notify(event: JobEvent, channels: Sequence[Channel]) -> None:
    for send in channels:
        try:
            send(event)
        except Exception:
            log.exception("Could not send %s for job %s", event.event, event.job_id)


class JobNotifier:
    def __init__(self, store: JobStore, channels: Sequence[Channel]) -> None:
        self._store = store
        self._channels = channels

    def job_finished(self, job_id: str, job_dir: Path) -> None:
        try:
            event = job_event(self._store, job_id, job_dir)
        except Exception:
            log.exception("Could not build the notification for job %s", job_id)
            return
        threading.Thread(
            target=notify, args=(event, self._channels), name=f"notify-{job_id}"
        ).start()
