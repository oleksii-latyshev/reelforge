import base64
import time
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, field
from pathlib import Path

import httpx

from reelforge.modules.providers.errors import (
    CloudError,
    RequestFailedError,
    ResponseFailedError,
    StillRunningError,
)
from reelforge.shared import JsonValue

type Sleep = Callable[[float], None]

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


@dataclass(frozen=True)
class Retries:
    sleep: Sleep = time.sleep
    backoff: Backoff = field(default_factory=Backoff)


@dataclass(frozen=True)
class Call:
    method: str
    url: str
    headers: Mapping[str, str] | None = None
    params: Mapping[str, str] | None = None
    json: JsonValue = None
    content: bytes | None = None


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


def request(client: httpx.Client, call: Call, retries: Retries) -> httpx.Response:
    backoff = retries.backoff
    delays = backoff.delays()
    for attempt in range(1, backoff.attempts + 1):
        failure: CloudError
        try:
            response = client.request(
                call.method,
                call.url,
                headers=call.headers,
                params=call.params,
                json=call.json,
                content=call.content,
            )
        except httpx.TransportError as error:
            failure = RequestFailedError(call.method, call.url, error)
        else:
            if response.is_success:
                return response
            failure = ResponseFailedError(
                response.status_code,
                call.url,
                error_message(response),
                transient=response.status_code in TRANSIENT_STATUS,
            )
        if not failure.transient or attempt == backoff.attempts:
            raise failure
        retries.sleep(next(delays))
    raise AssertionError("unreachable")


def poll[T](check: Callable[[], T | None], retries: Retries) -> T:
    backoff = retries.backoff
    waited = 0.0
    for delay in backoff.delays():
        result = check()
        if result is not None:
            return result
        if waited >= backoff.timeout:
            raise StillRunningError(waited)
        retries.sleep(delay)
        waited += delay
    raise AssertionError("unreachable")


def retry[T](job: Callable[[], T], retries: Retries) -> T:
    backoff = retries.backoff
    delays = backoff.delays()
    for attempt in range(1, backoff.attempts + 1):
        try:
            return job()
        except CloudError as error:
            if not error.transient or attempt == backoff.attempts:
                raise
        retries.sleep(next(delays))
    raise AssertionError("unreachable")


def data_uri(path: Path, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"
