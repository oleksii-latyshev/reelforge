"""Submit, poll and retry helpers shared by the queue-based cloud adapters (fal, Replicate).

Every call goes through an injected `httpx.Client` and `sleep`, so tests replay recorded responses
with no network and no waiting (docs/architecture/providers.md › Cloud adapter shape).
"""

import base64
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

Sleep = Callable[[float], None]

# Too many requests, or the provider's side failed; the same request may succeed later.
TRANSIENT_STATUS = {408, 429, 500, 502, 503, 504}


class CloudError(Exception):
    """A cloud call failed; `transient` errors are worth retrying, permanent ones are not."""

    def __init__(self, message: str, *, transient: bool) -> None:
        super().__init__(message)
        self.transient = transient


@dataclass(frozen=True)
class Backoff:
    """Exponential delays between retries and status polls, capped at `maximum` seconds."""

    initial: float = 2.0
    factor: float = 1.5
    maximum: float = 15.0
    attempts: int = 4  # Tries per HTTP request and per generation, the first one included.
    timeout: float = 900.0  # Seconds of polling before a generation is given up.

    def delays(self) -> Iterator[float]:
        delay = self.initial
        while True:
            yield delay
            delay = min(delay * self.factor, self.maximum)


def error_message(response: httpx.Response) -> str:
    """The provider's own message: `detail` as a string, a `{message}` object (ElevenLabs) or a
    list of `{msg}` items."""
    try:
        body = response.json()
    except ValueError:
        return response.text[:300] or response.reason_phrase
    detail = body.get("detail") if isinstance(body, dict) else None
    if isinstance(detail, str):
        return detail
    if isinstance(detail, dict) and isinstance(message := detail.get("message"), str):
        return message
    if isinstance(detail, list):
        return "; ".join(str(item.get("msg", item)) for item in detail if isinstance(item, dict))
    return response.text[:300]


def request(
    client: httpx.Client,
    method: str,
    url: str,
    *,
    sleep: Sleep,
    backoff: Backoff,
    **kwargs: Any,
) -> httpx.Response:
    """Send one request, retrying transient failures; raise `CloudError` when it cannot succeed."""
    delays = backoff.delays()
    for attempt in range(1, backoff.attempts + 1):
        try:
            response = client.request(method, url, **kwargs)
        except httpx.TransportError as error:
            failure = CloudError(f"{method} {url} failed: {error}", transient=True)
        else:
            if response.is_success:
                return response
            failure = CloudError(
                f"{response.status_code} from {url}: {error_message(response)}",
                transient=response.status_code in TRANSIENT_STATUS,
            )
        if not failure.transient or attempt == backoff.attempts:
            raise failure
        sleep(next(delays))
    raise AssertionError("unreachable")


def poll[T](check: Callable[[], T | None], *, sleep: Sleep, backoff: Backoff) -> T:
    """Call `check` until it returns a result; it returns `None` while the job is still running."""
    waited = 0.0
    for delay in backoff.delays():
        result = check()
        if result is not None:
            return result
        if waited >= backoff.timeout:
            raise CloudError(f"Still running after {waited:.0f} s; gave up.", transient=False)
        sleep(delay)
        waited += delay
    raise AssertionError("unreachable")


def retry[T](job: Callable[[], T], *, sleep: Sleep, backoff: Backoff) -> T:
    """Run a whole generation again when it fails transiently (the provider's side broke)."""
    delays = backoff.delays()
    for attempt in range(1, backoff.attempts + 1):
        try:
            return job()
        except CloudError as error:
            if not error.transient or attempt == backoff.attempts:
                raise
        sleep(next(delays))
    raise AssertionError("unreachable")


def data_uri(path: Path, mime: str) -> str:
    """Inline a local file: the providers cannot read the Mac's disk, and there is no file host."""
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"


def motion_prompt(move: str) -> str:
    """Describe the camera move to a video model; the keyframe itself carries the content."""
    camera = {
        "push_in": "slow, steady camera push-in toward the subject",
        "pan_left": "slow, steady camera pan to the left",
        "pan_right": "slow, steady camera pan to the right",
    }[move]
    return f"{camera}; subtle natural motion, no cuts, keep the style of the image"
