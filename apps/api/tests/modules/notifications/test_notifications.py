import hashlib
import hmac
import json
import logging
import threading
from pathlib import Path
from typing import Any

import httpx
import pytest

from reelforge.core import Settings, connect
from reelforge.modules.jobs import SqliteJobStore
from reelforge.modules.notifications import JobEvent, JobNotifier, channels_of, job_event
from reelforge.modules.notifications.domain import sign
from reelforge.modules.notifications.errors import JobNotFinishedError
from reelforge.modules.notifications.infra.macos import macos
from reelforge.modules.notifications.infra.webhook import BACKOFF, SIGNATURE_HEADER, webhook
from reelforge.modules.notifications.service import notify
from reelforge.modules.providers import Retries

URL = "http://127.0.0.1:9999/hook"
SECRET = "test-secret"

DONE = JobEvent(
    event="job.done",
    job_id="abc",
    topic="Why octopuses have three hearts",
    status="done",
    failed_step=None,
    error=None,
    video_path="/jobs/abc/assemble/final.mp4",
    video_url="/api/jobs/abc/files/assemble/final.mp4",
    seconds=312.4,
    peak_memory_mb=9120,
)


@pytest.fixture
def store(tmp_path: Path) -> SqliteJobStore:
    return SqliteJobStore(lambda: connect(tmp_path / "reelforge.db"))


def test_a_done_job_reports_its_video_total_time_and_peak_memory(
    store: SqliteJobStore, tmp_path: Path
) -> None:
    job_id = store.create("Octopuses", "{}", None)
    store.update_node(job_id, "script", status="done", seconds=10.0, peak_memory_mb=6000)
    store.update_node(job_id, "keyframes", status="done", seconds=200.5, peak_memory_mb=9100)
    store.finish(job_id, "done")
    video = tmp_path / job_id / "assemble/final.mp4"
    video.parent.mkdir(parents=True)
    video.write_bytes(b"mp4")

    event = job_event(store, job_id, tmp_path / job_id)

    assert json.loads(event.body()) == {
        "event": "job.done",
        "job_id": job_id,
        "topic": "Octopuses",
        "status": "done",
        "failed_step": None,
        "error": None,
        "video_path": str(video.resolve()),
        "video_url": f"/api/jobs/{job_id}/files/assemble/final.mp4",
        "seconds": 210.5,
        "peak_memory_mb": 9100,
    }


def test_a_failed_job_reports_the_failed_step_and_its_error(
    store: SqliteJobStore, tmp_path: Path
) -> None:
    job_id = store.create("Octopuses", "{}", None)
    store.update_node(job_id, "script", status="failed", error="Ollama is not running.")
    store.finish(job_id, "failed")

    event = job_event(store, job_id, tmp_path / job_id)

    assert (event.event, event.status, event.failed_step, event.error) == (
        "job.failed",
        "failed",
        "script",
        "Ollama is not running.",
    )
    assert (event.video_path, event.video_url, event.seconds, event.peak_memory_mb) == (
        None,
        None,
        None,
        None,
    )


def test_an_unfinished_job_has_no_event(store: SqliteJobStore, tmp_path: Path) -> None:
    with pytest.raises(JobNotFinishedError, match="has not finished"):
        job_event(store, store.create("Octopuses", "{}", None), tmp_path)


def test_the_signature_is_the_hex_hmac_sha256_of_the_body() -> None:
    body = DONE.body()
    expected = hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()

    assert sign(body, SECRET) == f"sha256={expected}"


def test_the_webhook_posts_the_signed_json_body() -> None:
    received: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        received.append(request)
        return httpx.Response(204)

    webhook(URL, SECRET, client=httpx.Client(transport=httpx.MockTransport(handler)))(DONE)

    [sent] = received
    assert (sent.method, str(sent.url)) == ("POST", URL)
    assert sent.headers["content-type"] == "application/json"
    assert sent.headers[SIGNATURE_HEADER] == sign(sent.content, SECRET)
    assert json.loads(sent.content)["job_id"] == "abc"


def test_the_webhook_without_a_secret_sends_no_signature() -> None:
    received: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        received.append(request)
        return httpx.Response(200)

    webhook(URL, client=httpx.Client(transport=httpx.MockTransport(handler)))(DONE)

    assert SIGNATURE_HEADER not in received[0].headers


def test_the_webhook_retries_a_transient_failure() -> None:
    answers = iter([httpx.Response(503), httpx.Response(200)])
    waits: list[float] = []
    client = httpx.Client(transport=httpx.MockTransport(lambda _: next(answers)))

    webhook(URL, client=client, retries=Retries(waits.append, BACKOFF))(DONE)

    assert waits == [1.0]


def test_the_macos_channel_passes_the_text_as_arguments() -> None:
    calls: list[list[str]] = []

    def run(command: list[str], **_: Any) -> None:
        calls.append(command)

    macos(run)(DONE)

    [command] = calls
    assert command[0] == "osascript"
    assert command[-2:] == ["Reelforge: video ready", DONE.topic]


@pytest.mark.parametrize(
    ("env", "platform", "count"),
    [
        ({}, "darwin", 0),
        ({"REELFORGE_WEBHOOK_URL": URL}, "linux", 1),
        ({"REELFORGE_MACOS_NOTIFY": "1"}, "darwin", 1),
        ({"REELFORGE_MACOS_NOTIFY": "1"}, "linux", 0),
        ({"REELFORGE_MACOS_NOTIFY": "0"}, "darwin", 0),
        ({"REELFORGE_WEBHOOK_URL": URL, "REELFORGE_MACOS_NOTIFY": "1"}, "darwin", 2),
    ],
)
def test_the_environment_turns_channels_on(env: dict[str, str], platform: str, count: int) -> None:
    assert len(channels_of(Settings.from_environment(env), platform)) == count


def test_a_failing_channel_is_logged_and_the_next_still_runs(
    caplog: pytest.LogCaptureFixture,
) -> None:
    sent: list[JobEvent] = []

    def broken(_: JobEvent) -> None:
        raise RuntimeError("receiver is down")

    with caplog.at_level(logging.ERROR):
        notify(DONE, [broken, sent.append])

    assert sent == [DONE]
    assert "Could not send job.done for job abc" in caplog.text


def test_an_unreachable_webhook_does_not_raise(caplog: pytest.LogCaptureFixture) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    client = httpx.Client(transport=httpx.MockTransport(refuse))
    notify(DONE, [webhook(URL, client=client, retries=Retries(lambda _: None, BACKOFF))])

    assert "Could not send job.done" in caplog.text


def test_a_finished_job_is_sent_in_the_background(store: SqliteJobStore, tmp_path: Path) -> None:
    sent: list[JobEvent] = []
    job_id = store.create("Octopuses", "{}", None)
    store.finish(job_id, "failed")

    JobNotifier(store, [sent.append]).job_finished(job_id, tmp_path / job_id)
    for thread in threading.enumerate():
        if thread.name == f"notify-{job_id}":
            thread.join()

    assert [event.event for event in sent] == ["job.failed"]


def test_a_job_that_is_not_finished_is_logged_and_sends_nothing(
    store: SqliteJobStore, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    sent: list[JobEvent] = []
    job_id = store.create("Octopuses", "{}", None)

    with caplog.at_level(logging.ERROR):
        JobNotifier(store, [sent.append]).job_finished(job_id, tmp_path / job_id)

    assert sent == []
    assert f"Could not build the notification for job {job_id}" in caplog.text
