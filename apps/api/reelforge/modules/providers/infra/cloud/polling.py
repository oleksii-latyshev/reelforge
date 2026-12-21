import base64
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

from reelforge.modules.providers.errors import (
    CloudError,
    RequestFailedError,
    ResponseFailedError,
    StillRunningError,
)

Sleep = Callable[[float], None]

TRANSIENT_STATUS = {408, 429, 500, 502, 503, 504}


@dataclass(frozen=True)
class Backoff:
    initial: float = 2.0
    factor: float = 1.5
    maximum: float = 15.0
    attempts: int = 4
    timeout: float = 900.0

    def delays(self) -> Iterator[float]:
        delay = self.initial
        while True:
            yield delay
            delay = min(delay * self.factor, self.maximum)


def error_message(response: httpx.Response) -> str:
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


def request(  # noqa: PLR0913
    client: httpx.Client,
    method: str,
    url: str,
    *,
    sleep: Sleep,
    backoff: Backoff,
    **kwargs: Any,  # noqa: ANN401
) -> httpx.Response:
    delays = backoff.delays()
    for attempt in range(1, backoff.attempts + 1):
        failure: CloudError
        try:
            response = client.request(method, url, **kwargs)
        except httpx.TransportError as error:
            failure = RequestFailedError(method, url, error)
        else:
            if response.is_success:
                return response
            failure = ResponseFailedError(
                response.status_code,
                url,
                error_message(response),
                transient=response.status_code in TRANSIENT_STATUS,
            )
        if not failure.transient or attempt == backoff.attempts:
            raise failure
        sleep(next(delays))
    raise AssertionError("unreachable")


def poll[T](check: Callable[[], T | None], *, sleep: Sleep, backoff: Backoff) -> T:
    waited = 0.0
    for delay in backoff.delays():
        result = check()
        if result is not None:
            return result
        if waited >= backoff.timeout:
            raise StillRunningError(waited)
        sleep(delay)
        waited += delay
    raise AssertionError("unreachable")


def retry[T](job: Callable[[], T], *, sleep: Sleep, backoff: Backoff) -> T:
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
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"
