"""Job notifications: tell the owner when a job is done, failed or waiting for a review
(docs/architecture/overview.md › Notifications).

`notify(event)` sends one `JobEvent` through every channel the environment turns on: a webhook
(`REELFORGE_WEBHOOK_URL`) and a macOS notification (`REELFORGE_MACOS_NOTIFY=1`). A failing channel
is logged and never raises, so a notification can never fail a job.
"""

import hashlib
import hmac
import json
import logging
import os
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Mapping
from contextlib import nullcontext
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Literal

import httpx

from reelforge.modules.jobs import JobStore, steps_of
from reelforge.modules.workflows import job_workflow, video_file
from reelforge.providers.cloud.jobs import Backoff, Sleep, request

URL_VARIABLE = "REELFORGE_WEBHOOK_URL"
SECRET_VARIABLE = "REELFORGE_WEBHOOK_SECRET"
MACOS_VARIABLE = "REELFORGE_MACOS_NOTIFY"
SIGNATURE_HEADER = "X-Reelforge-Signature"
TIMEOUT = httpx.Timeout(5.0)
# Three tries within about ten seconds: a receiver that is down longer misses the event.
BACKOFF = Backoff(initial=1.0, factor=2.0, maximum=4.0, attempts=3)

EVENTS: dict[str, Literal["job.done", "job.failed", "job.waiting"]] = {
    "done": "job.done",
    "failed": "job.failed",
    "waiting": "job.waiting",
}
TITLES = {
    "done": "Reelforge: video ready",
    "failed": "Reelforge: job failed",
    "waiting": "Reelforge: the script needs your review",
}

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class JobEvent:
    """What the webhook receives as JSON; fields are `None` when not known."""

    event: Literal["job.done", "job.failed", "job.waiting"]
    job_id: str
    topic: str
    status: Literal["done", "failed", "waiting"]
    failed_step: str | None
    error: str | None
    video_path: str | None  # absolute path of the final MP4 on the worker's disk
    video_url: str | None  # API path of the final MP4, relative to the API's origin
    seconds: float | None  # sum of the recorded step times
    peak_memory_mb: int | None  # the highest step peak

    def body(self) -> bytes:
        return json.dumps(asdict(self), separators=(",", ":")).encode()


Channel = Callable[[JobEvent], None]


def sign(body: bytes, secret: str) -> str:
    """The signature header value: `sha256=` and the hex HMAC-SHA256 of the raw body."""
    return "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def webhook(
    url: str,
    secret: str | None = None,
    *,
    client: httpx.Client | None = None,
    sleep: Sleep = time.sleep,
) -> Channel:
    """POST the event as JSON, signed when a secret is set; retries transient failures."""

    def send(event: JobEvent) -> None:
        body = event.body()
        headers = {"Content-Type": "application/json", "User-Agent": "reelforge"}
        if secret:
            headers[SIGNATURE_HEADER] = sign(body, secret)
        with nullcontext(client) if client else httpx.Client(timeout=TIMEOUT) as http:
            request(http, "POST", url, sleep=sleep, backoff=BACKOFF, content=body, headers=headers)

    return send


def macos(run: Callable[..., Any] = subprocess.run) -> Channel:
    """Show a notification with `osascript`; the text is passed as arguments, never as script."""

    def send(event: JobEvent) -> None:
        title = TITLES[event.status]
        message = f"{event.topic}: {event.error}" if event.status == "failed" else event.topic
        script = [
            "on run argv",
            "display notification (item 2 of argv) with title (item 1 of argv)",
            "end run",
        ]
        arguments = [arg for line in script for arg in ("-e", line)]
        run(["osascript", *arguments, title, message], check=True, timeout=10)

    return send


def channels(env: Mapping[str, str] = os.environ, platform: str = sys.platform) -> list[Channel]:
    """The channels the environment turns on."""
    selected = []
    if url := env.get(URL_VARIABLE):
        selected.append(webhook(url, env.get(SECRET_VARIABLE)))
    if env.get(MACOS_VARIABLE) == "1" and platform == "darwin":
        selected.append(macos())
    return selected


def notify(event: JobEvent, to: list[Channel] | None = None) -> None:
    """Send `event` through each channel (default: those the environment turns on); never raises."""
    for send in channels() if to is None else to:
        try:
            send(event)
        except Exception:
            log.exception("Could not send %s for job %s", event.event, event.job_id)


def job_event(store: JobStore, job_id: str, job_dir: Path) -> JobEvent:
    """The event for a job that has reached `done`, `failed` or `waiting`, read from the queue."""
    stored = store.find(job_id)
    job = stored.record if stored else None
    status = job.status if job else None
    if job is None or status not in ("done", "failed", "waiting"):
        raise ValueError(f"Job {job_id} has not finished or stopped for a review")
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


def notify_job(store: JobStore, job_id: str, job_dir: Path) -> None:
    """Notify that a job finished or waits for a review, in the background so a slow receiver
    never holds the worker."""
    try:
        event = job_event(store, job_id, job_dir)
    except Exception:
        log.exception("Could not build the notification for job %s", job_id)
        return
    threading.Thread(target=notify, args=(event,), name=f"notify-{job_id}").start()
